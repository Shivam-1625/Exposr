"use strict";

window.ExposrVPN = (() => {

    let initialized = false;

    let vpnDetected = false;
    let vpnDetectionAvailable = false;
    let vpnDetectionDetails = null;

    let vpnSimulationEnabled = false;
    let scanInProgress = true;

    let explanations = null;
    let onFindingsChange = () => {};
    let onOpenDetails = () => {};

    const VPN_SIMULATION_PROFILES = {
        amsterdam: {
            ip: "203.0.113.42",
            isp: "Exposr Demo VPN",
            organisation: "Exposr Demo Network",
            asn: 64512,
            asn_name: "Exposr Demo Network",
            connection_type: "VPN server (simulated)",
            city: "Amsterdam",
            country: "Netherlands"
        },
        "new-york": {
            ip: "198.51.100.42",
            isp: "Exposr Demo VPN",
            organisation: "Exposr Demo Network",
            asn: 64513,
            asn_name: "Exposr Demo Network",
            connection_type: "VPN server (simulated)",
            city: "New York",
            country: "United States"
        },
        singapore: {
            ip: "192.0.2.42",
            isp: "Exposr Demo VPN",
            organisation: "Exposr Demo Network",
            asn: 64514,
            asn_name: "Exposr Demo Network",
            connection_type: "VPN server (simulated)",
            city: "Singapore",
            country: "Singapore"
        }
    };

    let elements = {};
    function getElements() {

        const panel = document.getElementById(
            "vpn-simulation-panel"
        );

        return {
            toggle: document.getElementById(
                "vpn-simulation-toggle"
            ),

            panel,

            profile: document.getElementById(
                "vpn-profile"
            ),

            status: document.getElementById(
                "vpn-simulation-status"
            ),

            panelEyebrow: panel?.querySelector(
                ".vpn-simulation-content .eyebrow, " +
                ".vpn-simulation-info .eyebrow"
            ),

            panelTitle: panel?.querySelector(
                ".vpn-simulation-content h3, " +
                ".vpn-simulation-info h3"
            ),

            panelDescription: panel?.querySelector(
                ".vpn-simulation-description, " +
                ".vpn-simulation-content > p:not(.eyebrow), " +
                ".vpn-simulation-info > p:not(.eyebrow)"
            ),

            panelControls: panel?.querySelector(
                ".vpn-simulation-controls"
            ),

            detailsButton: document.getElementById(
                "vpn-view-details"
            )
        };
    }

    function setText(element, value) {
        if (element) {
            element.textContent = value ?? "";
        }
    }

    function getExplanation(mode) {
        if (mode === "detected") {
            return explanations?.vpn_detection ?? null;
        }
        return explanations?.vpn_simulation ?? null;
    }

    function notifyFindingsChange() {
        onFindingsChange();
    }

    function updatePanel() {
        if (!elements.panel) {
            return;
        }

        const actualVpnMode =
            vpnDetectionAvailable && vpnDetected;

        if (actualVpnMode) {
            vpnSimulationEnabled = false;
            elements.toggle.checked = true;
            elements.toggle.disabled = true;
            elements.toggle.setAttribute(
                "aria-checked",
                "true"
            );
            elements.profile.disabled = true;
            elements.panel.hidden = false;
            elements.panel.classList.add(
                "is-vpn-detected"
            );

            if (elements.panelControls) {
                elements.panelControls.hidden = true;
            }

            setText(
                elements.panelEyebrow,
                "NETWORK STATUS"
            );

            const explanation = getExplanation("detected");

            setText(
                elements.panelTitle,
                explanation?.title || "VPN Connection Detected"
            );

            setText(
                elements.panelDescription,
                explanation?.short_description ||
                "The public IP address is associated with known VPN infrastructure."
            );

            setText(
                elements.status,
                "Actual network observation · IP-based classification · Not a simulation."
            );
            return;
        }
        elements.toggle.checked = vpnSimulationEnabled;
        elements.toggle.disabled = scanInProgress;
        elements.toggle.setAttribute(
            "aria-checked",
            String(vpnSimulationEnabled)
        );
        elements.profile.disabled =
            scanInProgress || !vpnSimulationEnabled;
        if (elements.panelControls) {
            elements.panelControls.hidden = false;
        }
        elements.panel.classList.remove(
            "is-vpn-detected"
        );
        elements.panel.hidden = !vpnSimulationEnabled;
        const simulationExplanation =
            getExplanation("simulation");

        setText(
            elements.panelEyebrow,
            "SIMULATION ACTIVE"
        );

        setText(
            elements.panelTitle,
            simulationExplanation?.title ||
            "Explore VPN Exposure"
        );

        setText(
            elements.panelDescription,
            simulationExplanation?.short_description ||
            "Explore how selected network information may appear when using a VPN."
        );
        setText(
            elements.status,
            "Your actual network connection remains unchanged. This is a visual simulation."
        );
    }

    function getDisplayedFindings(actualFindings) {

        const displayedFindings = actualFindings.map(
            (finding) => {

                const {
                    simulated,
                    ...originalFinding
                } = finding;

                return {
                    ...originalFinding,
                    details:
                        finding.details &&
                        typeof finding.details === "object"
                            ? { ...finding.details }
                            : finding.details
                };
            }
        );

        if (
            !vpnSimulationEnabled ||
            (vpnDetectionAvailable && vpnDetected)
        ) {
            return displayedFindings;
        }

        const selectedProfile =
            elements.profile?.value || "amsterdam";

        const profile =
            VPN_SIMULATION_PROFILES[selectedProfile] ||
            VPN_SIMULATION_PROFILES.amsterdam;

        return displayedFindings.map((finding) => {
            if (finding.id === "ip_address") {
                return {
                    ...finding,
                    source: "local_simulation",
                    status: "available",
                    value: profile.ip,
                    simulated: true
                };
            }
            if (finding.id === "isp_information") {
                return {
                    ...finding,
                    source: "local_simulation",
                    status: "available",
                    value: profile.isp,
                    details: { ...profile },
                    simulated: true
                };
            }
            return finding;
        });
    }

    function setDetection(result) {
        scanInProgress = false;
        vpnDetectionAvailable = false;
        vpnDetected = false;
        vpnDetectionDetails = null;

        const details = result?.details;
        const providers = details?.providers;
        const validProvider = (provider) => provider &&
            typeof provider.available === "boolean" &&
            (provider.available
                ? typeof provider.vpn_detected === "boolean"
                : provider.vpn_detected === null);

        if (result?.id === "vpn_detection" &&
            result.status === "available" &&
            providers &&
            validProvider(providers.layer3_intel) &&
            validProvider(providers.proxycheck) &&
            (providers.layer3_intel.available || providers.proxycheck.available)) {
            const combined = providers.layer3_intel.vpn_detected === true ||
                providers.proxycheck.vpn_detected === true;
            if (details.vpn_detected === combined && details.flags?.vpn === combined) {
                vpnDetectionAvailable = true;
                vpnDetected = combined;
                vpnDetectionDetails = details;
            }
        }

        if (vpnDetected) vpnSimulationEnabled = false;
        updatePanel();
    }

    function beginScan() {
        scanInProgress = true;
        vpnDetectionAvailable = false;
        vpnDetected = false;
        vpnDetectionDetails = null;
        elements.toggle.disabled = true;
        elements.profile.disabled = true;
        elements.panel.hidden = true;
    }

    function setExplanations(data) {
        explanations = data || null;
    }

    function registerEvents() {
        elements.toggle.addEventListener(
            "change",
            () => {
                if (vpnDetectionAvailable && vpnDetected) {
                    vpnSimulationEnabled = false;
                    updatePanel();
                    return;
                }
                vpnSimulationEnabled =
                    elements.toggle.checked;
                updatePanel();
                notifyFindingsChange();
            }
        );
        elements.profile.addEventListener(
            "change",
            () => {
                if (
                    vpnSimulationEnabled &&
                    !vpnDetected
                ) {
                    notifyFindingsChange();
                }
            }
        );
        elements.detailsButton.addEventListener(
            "click",
            () => {
                onOpenDetails();
            }
        );
    }

    function init(options = {}) {
        if (initialized) {
            return;
        }
        elements = getElements();
        if (
            !elements.toggle ||
            !elements.panel ||
            !elements.profile ||
            !elements.status
        ) {
            console.error(
                "Exposr VPN: Required HTML elements are missing."
            );
            return;
        }
        onFindingsChange =
            typeof options.onFindingsChange === "function"
                ? options.onFindingsChange
                : () => {};
        onOpenDetails =
            typeof options.onOpenDetails === "function"
                ? options.onOpenDetails
                : () => {};
        registerEvents();
        initialized = true;
        updatePanel();
    }
    return {
        init,
        beginScan,
        setDetection,
        setExplanations,
        getDisplayedFindings,
        isVpnDetected: () => vpnDetected,
        isDetectionAvailable: () => vpnDetectionAvailable,
        isSimulationEnabled: () => vpnSimulationEnabled,
        getDetectionDetails: () => vpnDetectionDetails,
        getStatusSuffix: () => {
            if (vpnDetected) {
                const providers = vpnDetectionDetails?.providers || {};
                const names = [];
                if (providers.proxycheck?.vpn_detected === true) names.push("proxycheck.io");
                if (providers.layer3_intel?.vpn_detected === true) names.push("Layer3 Intel");
                return names.length
                    ? ` · VPN detected by ${names.join(" and ")}`
                    : " · VPN connection detected";
            }

            if (vpnSimulationEnabled) {
                return " · VPN simulation active";
            }

            if (vpnDetectionAvailable) {
                return " · No known VPN indicator detected";
            }
            return " · VPN detection unavailable";
        }
    };
})();
