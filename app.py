import ipaddress
import json
import time
from threading import Lock
from urllib.request import Request, urlopen
from urllib.parse import urlencode
from flask import Flask, jsonify, render_template, request
from werkzeug.middleware.proxy_fix import ProxyFix
from exposr.explanations import load_explanations

app = Flask(__name__)

# ISP lookup cache
ISP_CACHE = {}
ISP_CACHE_TTL = 3600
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

            if cached and current_time - cached["timestamp"] < ISP_CACHE_TTL:
                return cached["data"]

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
            ISP_CACHE[cache_key] = {
                "timestamp": current_time,
                "data": result
            }

        return result

    except Exception as error:
        app.logger.warning("ISP lookup failed: %s", error)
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

app.wsgi_app = ProxyFix(app.wsgi_app, x_for=3)

@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = (
        "camera=(), microphone=(), geolocation=()"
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

    detection = (
        lookup_vpn_intelligence(ip_address)
        if ip_address
        else None
    )

    return jsonify({
        "id": "vpn_detection",
        "source": "layer3_intel_open_api",
        "status": "available" if detection else "unavailable",
        "value": (
            detection["classification"]
            if detection
            else None
        ),
        "details": (
            detection["details"]
            if detection
            else None
        )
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
