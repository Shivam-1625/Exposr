import ipaddress
import json
import os
import time
from threading import Lock
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import urlencode
from flask import Flask, jsonify, render_template, request
from werkzeug.middleware.proxy_fix import ProxyFix
from exposr.explanations import load_explanations

app = Flask(__name__)

def _cache_put(cache, key, value, maximum=500):
    """Caller holds the corresponding cache lock."""
    now = time.time()
    if key not in cache and len(cache) >= maximum:
        oldest = min(cache, key=lambda item: cache[item]["timestamp"])
        cache.pop(oldest, None)
    cache[key] = {"timestamp": now, "data": value}


# ISP lookup cache
ISP_CACHE = {}
ISP_CACHE_TTL = 3600
ISP_FAILURE_TTL = 45
ISP_CACHE_MAX = 500
ISP_CACHE_LOCK = Lock()


def get_isp_information(ip_address):
    """Retrieve ISP information for a public IP address."""

    try:
        parsed_ip = ipaddress.ip_address(ip_address)

        if not parsed_ip.is_global:
            return None

        cache_key = str(parsed_ip)
        current_time = time.time()

        with ISP_CACHE_LOCK:
            cached = ISP_CACHE.get(cache_key)

            if cached:
                ttl = ISP_CACHE_TTL if cached["data"] is not None else ISP_FAILURE_TTL
                if current_time - cached["timestamp"] < ttl:
                    return cached["data"]
                ISP_CACHE.pop(cache_key, None)

        params = urlencode({"ip": cache_key})
        api_url = f"https://ip-info.com/json?{params}"

        api_request = Request(
            api_url,
            headers={"User-Agent": "Exposr/1.0"}
        )

        with urlopen(api_request, timeout=5) as response:
            if response.status != 200:
                return None

            data = json.loads(response.read().decode("utf-8"))

        if not isinstance(data, dict):
            return None

        isp_name = (
            data.get("isp")
            or data.get("org")
            or data.get("as_name")
        )

        if not isp_name:
            return None

        result = {
            "isp": isp_name,
            "organisation": data.get("org"),
            "asn": data.get("asn"),
            "asn_name": data.get("as_name"),
            "connection_type": data.get("connection_type")
        }

        with ISP_CACHE_LOCK:
            _cache_put(ISP_CACHE, cache_key, result, ISP_CACHE_MAX)

        return result

    except Exception as error:
        app.logger.warning("ISP lookup failed: %s", type(error).__name__)
        if "cache_key" in locals():
            with ISP_CACHE_LOCK:
                _cache_put(ISP_CACHE, cache_key, None, ISP_CACHE_MAX)
        return None


# proxycheck.io VPN intelligence
PROXYCHECK_CACHE = {}
PROXYCHECK_CACHE_TTL = 3600
PROXYCHECK_CACHE_LOCK = Lock()

# Temporarily suppress requests after a confirmed quota error.
PROXYCHECK_QUOTA_BLOCKED_UNTIL = 0
PROXYCHECK_QUOTA_LOCK = Lock()


def lookup_proxycheck(ip_address):
    """Retrieve VPN intelligence from proxycheck.io v2."""
    global PROXYCHECK_QUOTA_BLOCKED_UNTIL

    try:
        parsed_ip = ipaddress.ip_address(ip_address)

        if not parsed_ip.is_global:
            return None

        cache_key = str(parsed_ip)
        now = time.time()

        with PROXYCHECK_CACHE_LOCK:
            cached = PROXYCHECK_CACHE.get(cache_key)

            if cached and now - cached["timestamp"] < PROXYCHECK_CACHE_TTL:
                return cached["data"]

        with PROXYCHECK_QUOTA_LOCK:
            if now < PROXYCHECK_QUOTA_BLOCKED_UNTIL:
                return None

        params = {
            "vpn": "1",
            "asn": "1"
        }

        api_key = os.environ.get("PROXYCHECK_API_KEY", "").strip()

        if api_key:
            params["key"] = api_key

        url = (
            f"https://proxycheck.io/v2/{cache_key}?"
            f"{urlencode(params)}"
        )

        req = Request(
            url,
            headers={
                "Accept": "application/json",
                "User-Agent": "Exposr/1.0"
            }
        )

        try:
            with urlopen(req, timeout=6) as response:
                data = json.loads(response.read().decode("utf-8"))
        except HTTPError as error:
            if error.code == 429:
                with PROXYCHECK_QUOTA_LOCK:
                    PROXYCHECK_QUOTA_BLOCKED_UNTIL = time.time() + 3600
                app.logger.warning("proxycheck.io rate limit: HTTP 429; cooldown active")
            raise

        if not isinstance(data, dict):
            raise ValueError("Invalid proxycheck.io response")

        status = data.get("status")

        if status not in ("ok", "warning"):
            message = str(data.get("message", "Unknown API error"))
            lower_message = message.lower()

            quota_terms = (
                "daily limit",
                "daily allowance",
                "quota exceeded",
                "queries exhausted",
                "out of queries"
            )

            if any(term in lower_message for term in quota_terms):
                # Conservative temporary cooldown. This is not
                # an assumption about the provider's reset time.
                with PROXYCHECK_QUOTA_LOCK:
                    PROXYCHECK_QUOTA_BLOCKED_UNTIL = (
                        time.time() + 3600
                    )

                app.logger.warning(
                    "proxycheck.io daily allowance unavailable"
                )
            else:
                app.logger.warning(
                    "proxycheck.io rejected the lookup: %s",
                    message[:200]
                )

            return None

        record = data.get(cache_key)

        if not isinstance(record, dict):
            raise ValueError("Missing proxycheck.io IP record")

        proxy = record.get("proxy")
        network_type = record.get("type")

        if proxy not in ("yes", "no"):
            raise ValueError("Invalid proxy classification")

        # A positive VPN result requires an explicit VPN type,
        # not merely proxy=yes or a hosting-network classification.
        vpn_detected = (
            proxy == "yes" and network_type == "VPN"
        )

        operator = record.get("operator")
        if not isinstance(operator, dict):
            operator = {}

        policies = operator.get("policies")
        if not isinstance(policies, dict):
            policies = {}

        protocols = operator.get("protocols")
        if not isinstance(protocols, list):
            protocols = []

        result = {
            "vpn_detected": vpn_detected,
            "proxy": proxy == "yes",
            "network_type": network_type,
            "provider": operator.get("name"),
            "provider_url": operator.get("url"),
            "anonymity": operator.get("anonymity"),
            "protocols": [
                p for p in protocols if isinstance(p, str)
            ][:20],
            "policies": {
                key: policies.get(key)
                for key in (
                    "logging",
                    "free_access",
                    "paid_access",
                    "ad_filtering",
                    "port_forwarding"
                )
            },
            "network": {
                "asn": record.get("asn"),
                "name": record.get("organisation")
                        or record.get("provider"),
                "type": network_type
            },
            "location": {
                "city": record.get("city"),
                "region": record.get("region"),
                "country": record.get("country")
            }
        }

        with PROXYCHECK_CACHE_LOCK:
            if len(PROXYCHECK_CACHE) >= 500:
                oldest = min(
                    PROXYCHECK_CACHE,
                    key=lambda key: PROXYCHECK_CACHE[key]["timestamp"]
                )
                PROXYCHECK_CACHE.pop(oldest, None)

            PROXYCHECK_CACHE[cache_key] = {
                "timestamp": time.time(),
                "data": result
            }

        return result

    except (ValueError, HTTPError, URLError, TimeoutError) as error:
        app.logger.warning(
            "proxycheck.io lookup unavailable: %s",
            error
        )
        return None
    except Exception:
        app.logger.exception("Unexpected proxycheck.io lookup error")
        return None


# VPN detection cache
VPN_CACHE = {}
VPN_CACHE_TTL = 3600
VPN_CACHE_LOCK = Lock()


def lookup_vpn_intelligence(ip_address):
    """Look up VPN indicators for a visitor's public IPv4 address."""

    try:
        parsed_ip = ipaddress.ip_address(ip_address)

        # Layer3 Open API currently supports IPv4 only.
        if isinstance(parsed_ip, ipaddress.IPv6Address):
            if parsed_ip.ipv4_mapped:
                parsed_ip = parsed_ip.ipv4_mapped
            else:
                return None

        if not parsed_ip.is_global:
            return None

        cache_key = str(parsed_ip)
        current_time = time.time()

        # Check cache.
        with VPN_CACHE_LOCK:
            cached = VPN_CACHE.get(cache_key)

            if cached:
                if current_time - cached["timestamp"] < VPN_CACHE_TTL:
                    return cached["data"]

                VPN_CACHE.pop(cache_key, None)

        api_url = f"https://api.layer3intel.com/open/{cache_key}"

        api_request = Request(
            api_url,
            headers={
                "Accept": "application/json",
                "User-Agent": "Exposr/1.0"
            }
        )

        with urlopen(api_request, timeout=8) as response:
            if response.status != 200:
                raise ValueError(
                    f"Layer3 API returned HTTP {response.status}"
                )

            data = json.loads(response.read().decode("utf-8"))

        if not isinstance(data, dict) or data.get("ip") != cache_key:
            raise ValueError("Invalid IP intelligence response.")

        raw_flags = data.get("flags")

        # Do not treat a missing VPN flag as a negative result.
        if (
            not isinstance(raw_flags, dict)
            or not isinstance(raw_flags.get("vpn"), bool)
        ):
            raise ValueError("VPN detection flag is missing or invalid.")

        # Preserve only documented boolean detection flags.
        flag_names = (
            "anonymizer",
            "proxy",
            "vpn",
            "tor",
            "relay",
            "hosting"
        )

        flags = {
            name: raw_flags.get(name)
            if isinstance(raw_flags.get(name), bool)
            else None
            for name in flag_names
        }

        vpn_detected = flags["vpn"] is True

        classification = (
            "VPN connection detected"
            if vpn_detected
            else "No known VPN indicator detected"
        )

        risk = data.get("risk")
        if not isinstance(risk, dict):
            risk = {}

        network = data.get("network")
        if not isinstance(network, dict):
            network = {}

        location = data.get("location")
        if not isinstance(location, dict):
            location = {}

        routing = data.get("routing")
        if not isinstance(routing, dict):
            routing = {}

        details = {
            "ip": cache_key,
            "vpn_detected": vpn_detected,
            "network_type": data.get("type"),
            "flags": flags,

            "risk": {
                "score": risk.get("score"),
                "level": risk.get("level"),
                "reasons": risk.get("reasons", [])
            },

            "network": {
                "asn": network.get("asn"),
                "name": network.get("name"),
                "type": network.get("type"),
                "prefix": network.get("prefix")
            },

            "location": {
                "country": location.get("country"),
                "region": location.get("region"),
                "city": location.get("city"),
                "timezone": location.get("timezone"),
                "confidence": location.get("confidence")
            },

            "routing": {
                "shape": routing.get("shape"),
                "first_seen": routing.get("first_seen"),
                "origins": routing.get("origins"),
                "current_since": routing.get("current_since")
            }
        }

        result = {
            "classification": classification,
            "details": details
        }

        # Remove expired entries and bound cache size.
        with VPN_CACHE_LOCK:
            expired_keys = [
                key
                for key, entry in VPN_CACHE.items()
                if current_time - entry["timestamp"] >= VPN_CACHE_TTL
            ]

            for key in expired_keys:
                VPN_CACHE.pop(key, None)

            if len(VPN_CACHE) >= 500:
                oldest_key = min(
                    VPN_CACHE,
                    key=lambda key: VPN_CACHE[key]["timestamp"]
                )
                VPN_CACHE.pop(oldest_key, None)

            VPN_CACHE[cache_key] = {
                "timestamp": current_time,
                "data": result
            }

        return result

    except Exception as error:
        app.logger.warning(
            "VPN intelligence lookup failed: %s",
            error
        )
        return None

def parse_trusted_proxy_count(raw):
    """Fail closed when the trusted reverse-proxy count is invalid."""
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        return 0
    if not isinstance(raw, str) or not raw.strip().isdigit():
        raise RuntimeError("TRUSTED_PROXY_COUNT must be an integer from 0 to 5")
    count = int(raw.strip())
    if count > 5:
        raise RuntimeError("TRUSTED_PROXY_COUNT must be an integer from 0 to 5")
    return count


def apply_proxy_trust(flask_app, trusted):
    if type(trusted) is not int or not 0 <= trusted <= 5:
        raise RuntimeError("Invalid trusted proxy count")
    if trusted:
        flask_app.wsgi_app = ProxyFix(flask_app.wsgi_app, x_for=trusted)
    return flask_app


apply_proxy_trust(app, parse_trusted_proxy_count(os.environ.get("TRUSTED_PROXY_COUNT")))

@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = (
    "camera=(self), microphone=(self), geolocation=(self)"
    )
    response.headers["Content-Security-Policy"] = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "img-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'none'; "
    "form-action 'self'"
    )
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, private"
    if request.is_secure and os.environ.get("ENABLE_HSTS") == "1":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    return response

@app.route("/")
def home():
    return render_template("index.html")

@app.route("/health")
def health():
    return jsonify(
        status="ok",
        application="Exposr"
    )

@app.route("/api/ip")
def get_ip():
    ip_address = request.remote_addr

    return jsonify({
        "id": "ip_address",
        "source": "server_connection",
        "status": "available" if ip_address else "unavailable",
        "value": ip_address
    })

@app.route("/api/isp")
def get_isp():
    ip_address = request.remote_addr

    if not ip_address:
        return jsonify({
            "id": "isp_information",
            "source": "external_ip_intelligence",
            "status": "unavailable",
            "value": None,
            "details": None
        })

    isp_data = get_isp_information(ip_address)

    return jsonify({
        "id": "isp_information",
        "source": "external_ip_intelligence",
        "status": "available" if isp_data else "unavailable",
        "value": isp_data["isp"] if isp_data else None,
        "details": isp_data
    })

@app.route("/api/vpn")
def get_vpn_detection():
    ip_address = request.remote_addr

    if not ip_address:
        return jsonify({
            "id": "vpn_detection",
            "source": "layer3_intel_open_api",
            "status": "unavailable",
            "value": None,
            "details": None
        })

    # Network-bound lookups run concurrently; neither provider is trusted blindly.
    with ThreadPoolExecutor(max_workers=2) as executor:
        layer3_future = executor.submit(lookup_vpn_intelligence, ip_address)
        proxycheck_future = executor.submit(lookup_proxycheck, ip_address)
        layer3 = layer3_future.result()
        proxycheck = proxycheck_future.result()

    if not layer3 and not proxycheck:
        return jsonify({
            "id": "vpn_detection",
            "source": "layer3_intel_open_api",
            "status": "unavailable",
            "value": None,
            "details": None
        })

    layer3_details = layer3["details"] if layer3 else {}

    layer3_detected = (
        layer3_details.get("vpn_detected") is True
    )

    proxycheck_detected = (
        proxycheck is not None
        and proxycheck["vpn_detected"] is True
    )

    vpn_detected = layer3_detected or proxycheck_detected

    classification = (
        "VPN connection detected"
        if vpn_detected
        else "No known VPN indicator detected"
    )

    # Keep the existing frontend-compatible response structure.
    flags = dict(layer3_details.get("flags") or {})

    flags["vpn"] = vpn_detected

    details = {
        **layer3_details,
        "ip": ip_address,
        "vpn_detected": vpn_detected,
        "flags": flags,
        "network_type": (
            proxycheck.get("network_type")
            if proxycheck_detected
            else layer3_details.get("network_type")
        ),
        "network": (
            proxycheck.get("network")
            if proxycheck_detected
            else layer3_details.get("network", {})
        ),
        "location": (
            proxycheck.get("location")
            if proxycheck_detected
            else layer3_details.get("location", {})
        ),
        "vpn_provider": (
            proxycheck.get("provider")
            if proxycheck_detected
            else None
        ),
        "vpn_provider_url": (
            proxycheck.get("provider_url")
            if proxycheck_detected
            else None
        ),
        "providers": {
            "layer3_intel": {
                "available": layer3 is not None,
                "vpn_detected": (
                    layer3_detected if layer3 else None
                )
            },
            "proxycheck": {
                "available": proxycheck is not None,
                "vpn_detected": (
                    proxycheck_detected if proxycheck else None
                ),
                "details": proxycheck
            }
        }
    }

    return jsonify({
        "id": "vpn_detection",

        # Retained temporarily for compatibility with the
        # existing app.js and vpn.js validation checks.
        "source": "layer3_intel_open_api",

        "status": "available",
        "value": classification,
        "details": details
    })

@app.route("/api/headers")
def get_request_headers():
    header_names = [
        "User-Agent",
        "Accept",
        "Accept-Language",
        "Accept-Encoding",
        "DNT",
        "Sec-CH-UA",
        "Sec-CH-UA-Platform",
        "Sec-Fetch-Site"
    ]

    findings = []

    for name in header_names:
        value = request.headers.get(name)

        findings.append({
            "id": "header_" + name.lower().replace("-", "_"),
            "source": "http_request_header",
            "status": "available" if value else "unavailable",
            "value": value
        })

    return jsonify(findings)


@app.route("/api/explanations")
def get_explanations():
    return jsonify(load_explanations())


if __name__ == "__main__":
    app.run(debug=False)
