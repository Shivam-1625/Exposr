"use strict";

const scanButton = document.getElementById("start-scan");
const reportStatus = document.getElementById("report-status");
const reportLayout = document.getElementById("report-layout");
const reportEmpty = document.getElementById("report-empty");
const findingsGrid = document.getElementById("findings-grid");
const findingsCount = document.getElementById("findings-count");
const highlightsGrid = document.getElementById("highlights-grid");

const detailSidebar = document.getElementById("detail-sidebar");
const closeSidebarButton = document.getElementById("close-sidebar");

const detailCategory = document.getElementById("detail-category");
const detailTitle = document.getElementById("detail-title");
const detailShortDescription = document.getElementById(
    "detail-short-description"
);
const detailValue = document.getElementById("detail-value");
const detailSource = document.getElementById("detail-source");
const detailDescription = document.getElementById("detail-description");
const detailMisuse = document.getElementById("detail-misuse");
const detailLimitations = document.getElementById("detail-limitations");
const detailProtection = document.getElementById("detail-protection");

let explanations = null;
let findings = [];
let selectedFindingId = null;
let actualFindings = [];
const pendingPermissionRequests = new Set();
const permissionFeedback = new Map();
const permissionBaseFindings = new Map();

const permissionFindingNames = {
    protected_camera: "camera",
    protected_microphone: "microphone",
    permission_geolocation: "geolocation",
    permission_notifications: "notifications"
};


function applyPermissionResults() {
    const overrides = new Map(window.ExposrPermissionTests?.getFindings().map(item => [item.id,item]) || []);
    for (const id of Object.keys(permissionFindingNames)) {
        const index = actualFindings.findIndex(item => item.id === id);
        if (index < 0 && !overrides.has(id)) continue;
        const replacement = overrides.get(id) || permissionBaseFindings.get(id);
        if (replacement && index >= 0) actualFindings[index] = {...replacement};
        else if (replacement) actualFindings.push({...replacement});
        else if (index >= 0) actualFindings.splice(index, 1);
    }
    if (actualFindings.length) refreshDisplayedFindings();
}

window.ExposrPermissionTests?.setOnChange(applyPermissionResults);
async function requestFindingPermission(findingId) {
    const name = permissionFindingNames[findingId];
    if (!name || pendingPermissionRequests.has(findingId)) return;
    if (!window.ExposrPermissionTests?.request) return;

    pendingPermissionRequests.add(findingId);
    permissionFeedback.set(findingId, "Waiting for browser permission…");
    renderFindings();
    try {
        const result = await window.ExposrPermissionTests.request(name);
        permissionFeedback.delete(findingId);
    } 
    catch (error) {
    const cancelled =
        error?.name === "NotFoundError" ||
        error?.name === "AbortError";

    const denied =
        error?.name === "NotAllowedError" ||
        error?.name === "SecurityError" ||
        error?.code === 1;

    const message = denied
        ? "Access denied. Change this permission in your browser's site settings."
        : cancelled
            ? "Permission request cancelled or dismissed."
            : `Access not obtained: ${error?.message || "Request failed"}`;

    permissionFeedback.set(findingId, message);
    }finally {
        pendingPermissionRequests.delete(findingId);
        renderFindings();
    }
}

const detailValueLabel = document.getElementById(
    "detail-value-label"
);

const detailMetadata = document.getElementById("detail-metadata");

const detailEducationSections = document.getElementById(
    "detail-education-sections"
);

const vpnViewDetailsButton = document.getElementById(
    "vpn-view-details"
);

const detailValueBox = detailValue.closest(".detail-value-box");

const detailSummaryExtra = document.getElementById(
    "detail-summary-extra"
);

const regularDetailSections = [
    detailDescription.closest(".detail-section"),
    detailMisuse.closest(".detail-section"),
    detailLimitations.closest(".detail-section"),
    detailProtection.closest(".detail-section")
].filter(Boolean);

let sidebarReturnFocus = null;
let sidebarMode = null; // "finding" or "vpn"

/* Load the explanation knowledge base from Flask. */

async function loadExplanations() {
    const response = await fetch("/api/explanations");

    if (!response.ok) {
        throw new Error("Could not load explanations.");
    }

    return response.json();
}


/* Safely display text without interpreting it as HTML. */

function setText(element, value) {
    element.textContent = value ?? "";
}


function formatValue(value) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "Unavailable";
    }

    if (typeof value === "object") {
        return JSON.stringify(value);
    }

    return String(value);
}

/* Identify the likely browser from its User-Agent string. */

function identifyBrowser(userAgent) {
    if (typeof userAgent !== "string" || !userAgent) {
        return {
            name: "Unknown browser",
            version: null,
            method: "User-Agent unavailable"
        };
    }

    const patterns = [
        {
            name: "Microsoft Edge",
            regex: /Edg\/([\d.]+)/i
        },
        {
            name: "Opera",
            regex: /(?:OPR|Opera)\/([\d.]+)/i
        },
        {
            name: "Firefox",
            regex: /Firefox\/([\d.]+)/i
        },
        {
            name: "Google Chrome",
            regex: /Chrome\/([\d.]+)/i
        },
        {
            name: "Safari",
            regex: /Version\/([\d.]+).*Safari/i
        }
    ];

    for (const browser of patterns) {
        const match = userAgent.match(browser.regex);

        if (match) {
            return {
                name: browser.name,
                version: match[1],
                method: "User-Agent"
            };
        }
    }

    return {
        name: "Unknown browser",
        version: null,
        method: "No matching browser pattern"
    };
}


/* Check Brave's documented browser-specific API when available. */

async function identifyBrowserWithBrave(userAgent) {
    const result = identifyBrowser(userAgent);

    try {
        if (
            navigator.brave &&
            typeof navigator.brave.isBrave === "function"
        ) {
            const isBrave = await navigator.brave.isBrave();

            if (isBrave) {
                return {
                    ...result,
                    name: "Brave",
                    method: "Brave browser API"
                };
            }
        }
    } catch (error) {
        // Fall back to User-Agent identification.
    }

    return result;
}

/* Format the browser card without displaying the entire User-Agent. */

function formatCardValue(finding) {
    if (finding.id !== "browser_user_agent") {
        return formatValue(finding.value);
    }

    if (finding.status !== "available") {
        return "Unavailable";
    }

    const browser = finding.browserIdentity;

    if (!browser) {
        return "Browser identification unavailable";
    }

    if (!browser.version) {
        return browser.name;
    }

    return `${browser.name} · ${browser.version}`;
}

function getExplanation(finding) {
    if (finding.id === "browser_user_agent") {
        return explanations?.browser_identity ?? null;
    }

    return explanations?.[finding.id] ?? null;
}

function getTitle(finding) {
    return (
        getExplanation(finding)?.title ||
        "Explanation unavailable"
    );
}


function getCategory(finding) {
    return (
        getExplanation(finding)?.category ||
        "Browser signal"
    );
}

function refreshDisplayedFindings() {
    findings = ExposrVPN.getDisplayedFindings(actualFindings);
    renderFindings();

    const availableCount = findings.filter(
        (finding) => finding.status === "available"
    ).length;
    
    reportStatus.textContent =
        `${availableCount} of ${findings.length} observations available` +
        ExposrVPN.getStatusSuffix();

    if (sidebarMode === "vpn" && reportLayout.classList.contains("sidebar-open")) {
        showVpnDetails(false);
    } else if (selectedFindingId) {
        const selectedFinding = findings.find(
            (finding) => finding.id === selectedFindingId
        );

        if (selectedFinding) {
            const selectedCard = Array.from(
                reportLayout.querySelectorAll("[data-finding-id]")
            ).find(
                (card) => card.dataset.findingId === selectedFindingId
            );
            selectedCard?.setAttribute("aria-pressed", "true");
            showFindingDetails(selectedFinding);
        }
    }
}

/* Create one clickable finding card. */

function renderFindingCard(finding) {
    const explanation = getExplanation(finding);
    const isAvailable = finding.status === "available";

    const card = document.createElement("button");
    card.type = "button";
    card.className = "finding-card";
    card.dataset.findingId = finding.id;
    card.setAttribute("aria-pressed", "false");

    const top = document.createElement("div");
    top.className = "finding-card-top";

    const category = document.createElement("span");
    category.className = "finding-card-category";
    category.textContent = getCategory(finding);

    const indicator = document.createElement("span");
    indicator.className = "finding-card-indicator";
    indicator.classList.add(
        isAvailable ? "is-available" : "is-unavailable"
    );
    indicator.setAttribute("aria-hidden", "true");

    top.appendChild(category);

    // Apply simulated card styling and watermark.
    if (finding.simulated) {
        card.classList.add("is-simulated");

        const svgNamespace = "http://www.w3.org/2000/svg";

        const watermark = document.createElementNS(
            svgNamespace,
            "svg"
        );

        watermark.setAttribute("viewBox", "0 0 16 16");
        watermark.setAttribute("aria-hidden", "true");
        watermark.setAttribute("focusable", "false");

        watermark.classList.add("finding-card-watermark");

        const path = document.createElementNS(
            svgNamespace,
            "path"
        );

        path.setAttribute("fill", "currentColor");
        path.setAttribute("fill-rule", "evenodd");

        path.setAttribute(
            "d",
            "m4.736 1.968-.892 3.269-.014.058C2.113 5.568 1 6.006 1 6.5 1 7.328 4.134 8 8 8s7-.672 7-1.5c0-.494-1.113-.932-2.83-1.205l-.014-.058-.892-3.27c-.146-.533-.698-.849-1.239-.734C9.411 1.363 8.62 1.5 8 1.5s-1.411-.136-2.025-.267c-.541-.115-1.093.2-1.239.735m.015 3.867a.25.25 0 0 1 .274-.224c.9.092 1.91.143 2.975.143a30 30 0 0 0 2.975-.143.25.25 0 0 1 .05.498c-.918.093-1.944.145-3.025.145s-2.107-.052-3.025-.145a.25.25 0 0 1-.224-.274M3.5 10h2a.5.5 0 0 1 .5.5v1a1.5 1.5 0 0 1-3 0v-1a.5.5 0 0 1 .5-.5m-1.5.5q.001-.264.085-.5H2a.5.5 0 0 1 0-1h3.5a1.5 1.5 0 0 1 1.488 1.312 3.5 3.5 0 0 1 2.024 0A1.5 1.5 0 0 1 10.5 9H14a.5.5 0 0 1 0 1h-.085q.084.236.085.5v1a2.5 2.5 0 0 1-5 0v-.14l-.21-.07a2.5 2.5 0 0 0-1.58 0l-.21.07v.14a2.5 2.5 0 0 1-5 0zm8.5-.5h2a.5.5 0 0 1 .5.5v1a1.5 1.5 0 0 1-3 0v-1a.5.5 0 0 1 .5-.5"
        );

        watermark.appendChild(path);
        card.appendChild(watermark);
    }

    if (finding.simulated) {
        const simulationBadge = document.createElement("span");

        simulationBadge.className = "finding-card-simulation-badge";
        simulationBadge.textContent = "SIMULATED";

        top.appendChild(simulationBadge);
    }

    top.appendChild(indicator);

    card.appendChild(top);

    const title = document.createElement("h3");
    title.className = "finding-card-title";
    title.textContent = getTitle(finding);
    card.appendChild(title);

    const value = document.createElement("p");
    value.className = "finding-card-value";
    value.textContent = formatCardValue(finding);
    card.appendChild(value);

    const description = document.createElement("p");
    description.className = "finding-card-description";
    description.textContent =
        explanation?.short_description ||
        "A browser observation collected during this scan.";
    card.appendChild(description);

    const action = document.createElement("span");
    action.className = "finding-card-action";
    action.textContent = "View details →";
    card.appendChild(action);

    card.addEventListener("click", () => {
        selectFinding(finding.id);
    });

    return card;
}


/* Render all findings into the grid. */

const GROUPS = [
    ["Network intelligence", ["ip_address", "isp_information"]],
    ["Browser and environment", ["browser_language", "browser_timezone", "browser_platform", "browser_user_agent"]],
    ["Location and notifications", ["permission_geolocation", "permission_notifications"]],
    ...[...new Set(EXPOSR_HARDWARE_REGISTRY.map(entry => entry.group))].map(group => [
        group,
        EXPOSR_HARDWARE_REGISTRY.filter(entry => entry.group === group).map(entry => entry.id)
    ])
];

function completeHardwareInventory(observations) {
    const byId = new Map(observations.map(item => [item.id, item]));
    const extras = [
        {id:"permission_geolocation", source:"browser_access_boundary", status:"permission_required", value:null},
        {id:"permission_notifications", source:"browser_access_boundary", status:"permission_required", value:null}
    ];
    return [...EXPOSR_HARDWARE_REGISTRY.map(entry => byId.get(entry.id) || {
        id: entry.id,
        source: entry.method === "protected" || entry.method === "permission" ? "browser_access_boundary" : "browser_api",
        status: entry.method === "protected" ? "restricted" : entry.method === "permission" ? "permission_required" : "unsupported",
        value: null
    }), ...extras.map(entry => byId.get(entry.id) || entry)];
}

function findingStatusLabel(finding) {
    return ({unsupported:"Unsupported", restricted:"Not accessible", permission_required:"Permission required", not_tested:"Not tested", unavailable:"Unavailable"})[finding.status] || "Unavailable";
}

function renderFindings() {
    const openGroups = new Set(Array.from(findingsGrid.querySelectorAll("details[open] summary"), e => e.textContent.split(" · ")[0]));
    const hadGroups = findingsGrid.querySelector("details") !== null;
    findingsGrid.replaceChildren();
    highlightsGrid.replaceChildren();
    const highlights = ["ip_address", "isp_information", "browser_user_agent"];
    for (const id of highlights) {
        const finding = findings.find((item) => item.id === id);
        if (finding) highlightsGrid.appendChild(renderFindingCard(finding));
    }
    for (const [name, ids] of GROUPS) {
        const groupFindings = ids
            .map(id => findings.find(f => f.id === id))
            .filter(Boolean)
            // Stable sort: observed values first; retain registry order within each tier.
            .sort((a, b) => Number(b.status === "available") - Number(a.status === "available"));
        if (!groupFindings.length) continue;
        const group = document.createElement("details");
        group.className = "finding-group";
        group.open = hadGroups ? openGroups.has(name) : name === "Network intelligence";
        const summary = document.createElement("summary");
        const exposedCount = groupFindings.filter(f => f.status === "available").length;
        summary.textContent = `${name} · ${exposedCount} exposed · ${groupFindings.length - exposedCount} not exposed`;
        group.appendChild(summary);
        const list = document.createElement("div");
        list.className = "finding-list";
        for (const finding of groupFindings) {
            const wrapper = document.createElement("div");
            wrapper.className = "finding-row-wrap";
            const row = document.createElement("button");
            row.type = "button";
            row.className = "finding-row";
            row.dataset.findingId = finding.id;
            row.setAttribute("aria-pressed", String(finding.id === selectedFindingId));
            const label = document.createElement("span");
            label.className = "finding-row-label";
            const indicator = document.createElement("span");
            indicator.className = "finding-row-indicator";
            indicator.setAttribute("aria-hidden", "true");
            indicator.classList.add(
                finding.status === "available"
                    ? "is-available"
                    : finding.status === "unavailable"
                        ? "is-unavailable"
                        : "is-restricted"
            );
            const labelText = document.createElement("span");
            labelText.textContent = getTitle(finding);
            label.append(indicator, labelText);
            const value = document.createElement("span");
            value.className = "finding-row-value";
            value.textContent = finding.status === "available"
                ? formatCardValue(finding) : findingStatusLabel(finding);
            if (finding.status !== "available") row.classList.add("is-inaccessible");
            row.setAttribute("aria-label", `${getTitle(finding)}: ${value.textContent}. ${finding.status === "available" ? "Exposed" : findingStatusLabel(finding)}. View details`);
            row.append(label, value);
            row.addEventListener("click", () => selectFinding(finding.id));
            wrapper.appendChild(row);

            if (permissionFindingNames[finding.id]) {
                const identified = finding.status === "available";
                const pending = pendingPermissionRequests.has(finding.id);

                if (!identified) {
                    const action = document.createElement("button");

                    action.type = "button";
                    action.className =
                        "permission-action finding-permission-action";

                    action.textContent = pending
                        ? "Requesting…"
                        : "Request access";

                    action.disabled = pending;

                    action.setAttribute(
                        "aria-label",
                        `Request access: ${getTitle(finding)}`
                    );

                    action.addEventListener("click", event => {
                        event.stopPropagation();
                        requestFindingPermission(finding.id);
                    });

                    wrapper.appendChild(action);
                }

                const message = permissionFeedback.get(finding.id);

                // Don't repeat a successfully detected device name.
                if (message && !identified) {
                    const feedback = document.createElement("p");

                    feedback.className = "finding-permission-feedback";
                    feedback.setAttribute("role", "status");
                    feedback.textContent = message;

                    wrapper.appendChild(feedback);
                }
            }

                        list.appendChild(wrapper);
                    }
                    group.appendChild(list);
                    findingsGrid.appendChild(group);
                }
                findingsCount.textContent = `${findings.length} observations · automatic scan`;
            }

function renderFindingMetadata(finding) {
    detailMetadata.replaceChildren();

    const details =
        finding.id === "isp_information" &&
        finding.details &&
        typeof finding.details === "object"
            ? finding.details
            : null;

    if (!details) {
        detailMetadata.hidden = true;
        return;
    }

    const asn = details.asn;

    const asnValue =
        asn === null || asn === undefined
            ? null
            : /^AS/i.test(String(asn))
                ? String(asn)
                : `AS${asn}`;

    const location = [
        details.city,
        details.country
    ].filter(Boolean).join(", ");

    const rows = [
        ["Organisation", details.organisation],
        ["ASN", asnValue],
        ["ASN name", details.asn_name],
        ["Connection type", details.connection_type],
        ["Network location", location]
    ];

    let rowCount = 0;

    rows.forEach(([label, value]) => {
        if (value === null || value === undefined || value === "") {
            return;
        }

        const row = document.createElement("div");
        row.className = "detail-metadata-row";

        const labelElement = document.createElement("span");
        labelElement.className = "detail-metadata-label";
        labelElement.textContent = label;

        const valueElement = document.createElement("span");
        valueElement.className = "detail-metadata-value";
        valueElement.textContent = String(value);

        row.append(labelElement, valueElement);
        detailMetadata.appendChild(row);

        rowCount++;
    });

    detailMetadata.hidden = rowCount === 0;
}

function createSidebarSection(title, content) {
    const section = document.createElement("section");
    section.className = "detail-section";

    const heading = document.createElement("h4");
    heading.textContent = title;

    const paragraph = document.createElement("p");
    paragraph.textContent = content;

    section.append(heading, paragraph);

    return section;
}

function resetSidebarContent() {
    detailEducationSections.hidden = true;
    detailEducationSections.replaceChildren();

    regularDetailSections.forEach((section) => {
        section.hidden = false;
    });
    detailSidebar.classList.remove("is-vpn-context");

    detailSummaryExtra.replaceChildren();
    detailSummaryExtra.hidden = true;

    detailValueBox.hidden = false;

    if (detailValueBox) {
        detailValueBox.hidden = false;
    }
}

function addSummaryItem(label, value) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return;
    }

    const item = document.createElement("div");
    item.className = "detail-summary-item";

    const labelElement = document.createElement("span");
    labelElement.textContent = label;

    const valueElement = document.createElement("strong");
    valueElement.textContent = String(value);

    item.append(labelElement, valueElement);
    detailSummaryExtra.appendChild(item);
}
/* Populate the sidebar with the selected finding. */

function showFindingDetails(finding) {
    
    const isVpnAffected =
    finding.simulated === true ||
    (
        ExposrVPN.isVpnDetected() &&
        ["ip_address", "isp_information"].includes(finding.id)
    );

    resetSidebarContent();
    detailSidebar.classList.toggle("is-vpn-context", isVpnAffected);
    const explanation = getExplanation(finding);

    setText(
        detailValueLabel,
        finding.simulated ? "SIMULATED VALUE" : "OBSERVED VALUE"
    );
    renderFindingMetadata(finding);

    setText(detailCategory, getCategory(finding));
    setText(detailTitle, getTitle(finding));

    setText(
        detailShortDescription,
        explanation?.short_description ||
            "A browser observation collected during this scan."
    );

    setText(detailValue, finding.status === "available" ? formatValue(finding.value) : findingStatusLabel(finding));

    setText(
        detailSource,
        `Source: ${finding.source || "Not specified"} · ` +
        `Status: ${finding.status || "unknown"}`
    );

    if (!explanation) {
        setText(
            detailDescription,
            "This observation does not yet have a detailed explanation in Exposr's knowledge base."
        );

        setText(
            detailMisuse,
            "No explanation is available yet."
        );

        setText(
            detailLimitations,
            "The meaning and limitations of this observation have not been documented yet."
        );

        setText(
            detailProtection,
            "No specific recommendation is available yet."
        );

        return;
    }

    if (finding.status !== "available") {
        setText(
            detailDescription,
            finding.status === "restricted" ? "Standard browser APIs do not expose this information to ordinary websites." : finding.status === "permission_required" ? "This capability requires a separate permission or user action; Exposr has not requested access." : finding.status === "unsupported" ? "This browser did not expose a usable value through the supported API." : "Exposr could not obtain this observation in the current environment."
        );

        setText(
            detailMisuse,
            "An unavailable observation does not by itself establish that information is being hidden or that a security problem exists."
        );

        setText(
            detailLimitations,
            explanation.limitations ||
                "The value could not be obtained, so no conclusion should be drawn from it."
        );

        setText(
            detailProtection,
            explanation.protection ||
                "No special action is necessary based only on an unavailable observation."
        );

        return;
    }

    setText(
        detailDescription,
        explanation.description
    );

    setText(
        detailMisuse,
        explanation.misuse
    );

    setText(
        detailLimitations,
        explanation.limitations
    );

    setText(
        detailProtection,
        explanation.protection
    );
}

function showVpnDetails(shouldOpen = true) {
    const detected = ExposrVPN.isVpnDetected();
    const simulated = ExposrVPN.isSimulationEnabled();
    if (!detected && !simulated) {
        closeSidebar();
        return;
    }
    resetSidebarContent();
    detailSidebar.classList.add("is-vpn-context");
    detailSummaryExtra.hidden = false;
    detailMetadata.replaceChildren();
    detailMetadata.hidden = true;

    const ipFinding = findings.find(
        (finding) => finding.id === "ip_address"
    );

    const ispFinding = findings.find(
        (finding) => finding.id === "isp_information"
    );

    if (detected) {
        const details = ExposrVPN.getDetectionDetails() || {};
        const network = details.network || {};

        setText(detailValueLabel, "DETECTION RESULT");
        setText(detailValue, "VPN connection detected");

        setText(
            detailSource,
            "Actual network observation · Network intelligence classification"
        );

        addSummaryItem(
            "Observed IP",
            details.ip || ipFinding?.value
        );

        addSummaryItem(
            "Network organisation",
            network.name || ispFinding?.value
        );

        addSummaryItem(
            "Network type",
            details.network_type
        );

        addSummaryItem("VPN service", details.vpn_provider);
        const providers = details.providers || {};
        const detectedBy = [
            providers.proxycheck?.vpn_detected === true ? "proxycheck.io" : null,
            providers.layer3_intel?.vpn_detected === true ? "Layer3 Intel" : null
        ].filter(Boolean);
        addSummaryItem("Detected by", detectedBy.join(", "));
        const providerDetails = providers.proxycheck?.details || {};
        addSummaryItem("Reported anonymity", providerDetails.anonymity);
        addSummaryItem("Provider protocols (not current connection)",
            Array.isArray(providerDetails.protocols)
                ? providerDetails.protocols.join(", ") : null);

    } else {
        const profile = ispFinding?.details || {};

        const location = [
            profile.city,
            profile.country
        ].filter(Boolean).join(", ");

        setText(detailValueLabel, "SIMULATION PROFILE");
        setText(detailValue, location || "Selected example profile");

        setText(
            detailSource,
            "Illustrative values · Visual simulation only"
        );

        addSummaryItem("Example IP", ipFinding?.value);
        addSummaryItem("Example ISP", ispFinding?.value);
    }

    const explanation = explanations?.[
        detected ? "vpn_detection" : "vpn_simulation"
    ];

    // Clear any previous finding selection.
    selectedFindingId = null;

    reportLayout.querySelectorAll("[data-finding-id]").forEach((card) => {
        card.setAttribute("aria-pressed", "false");
    });

    // Set the sidebar heading.
    setText(
        detailCategory,
        detected ? "NETWORK STATUS" : "VPN SIMULATION"
    );

    setText(
        detailTitle,
        explanation?.title ||
            (detected ? "VPN Connection Detected" : "Explore VPN Exposure")
    );

    setText(
        detailShortDescription,
        explanation?.short_description || ""
    );


    // Hide the four ordinary finding sections.
    regularDetailSections.forEach((section) => {
        section.hidden = true;
    });

    // Clear the VPN education container.
    detailEducationSections.replaceChildren();

    // Populate educational sections from explanations.json.
    if (Array.isArray(explanation?.sections)) {
        explanation.sections.forEach((item) => {
            detailEducationSections.appendChild(
                createSidebarSection(
                    item.title || "Information",
                    item.content || ""
                )
            );
        });
    } else {
        detailEducationSections.appendChild(
            createSidebarSection(
                "Information",
                "Educational information is currently unavailable."
            )
        );
    }

    // Add actual VPN network metadata when detection is real.
    if (detected) {
        const details = ExposrVPN.getDetectionDetails() || {};
        const network = details.network || {};
        const location = details.location || {};
        const risk = details.risk || {};

        const metadata = [
            ["Network organisation", network.name],
            ["ASN", network.asn == null ? null : /^AS/i.test(String(network.asn)) ? String(network.asn) : `AS${network.asn}`],
            ["Network type", details.network_type],
            [
                "Approximate location",
                [location.city, location.country].filter(Boolean).join(", ")
            ],
            ["Risk level", risk.level],
            ["Risk score", risk.score]
        ].filter(([, value]) =>
            value !== null && value !== undefined && value !== ""
        );

        const providers = details.providers || {};
        const providerStatuses = [
            ["proxycheck.io", providers.proxycheck],
            ["Layer3 Intel", providers.layer3_intel]
        ];
        providerStatuses.forEach(([name, result]) => {
            if (!result) return;
            metadata.push([name, !result.available
                ? "Unavailable"
                : result.vpn_detected ? "VPN indicated" : "No VPN indicator"]);
        });
        const providerDetails = providers.proxycheck?.details || {};
        if (details.vpn_provider) {
            metadata.push(["VPN service (provider-reported)", details.vpn_provider]);
        }
        if (providerDetails.policies?.logging) {
            metadata.push(["Logging policy (unverified provider metadata)",
                providerDetails.policies.logging]);
        }

        if (metadata.length > 0) {
            const metadataText = metadata
                .map(([label, value]) => `${label}: ${value}`)
                .join("\n");

            detailEducationSections.appendChild(
                createSidebarSection(
                    "Network information",
                    metadataText
                )
            );
        }
    }

    detailEducationSections.hidden = false;

    sidebarMode = "vpn";
    if (shouldOpen) openSidebar(vpnViewDetailsButton);
}


/* Open the sidebar and make it available to keyboard users. */

function openSidebar(returnFocusElement = null) {
    if (returnFocusElement) sidebarReturnFocus = returnFocusElement;

    // This was missing!
    reportLayout.classList.add("sidebar-open");

    detailSidebar.setAttribute("aria-hidden", "false");
    detailSidebar.inert = false;

    const mobile = window.matchMedia("(max-width: 760px)").matches;
    detailBackdrop.hidden = !mobile;
    if (mobile) {
        detailSidebar.setAttribute("role", "dialog");
        detailSidebar.setAttribute("aria-modal", "true");
        closeSidebarButton.focus();
    } else {
        detailSidebar.removeAttribute("role");
        detailSidebar.removeAttribute("aria-modal");
    }
}


/* Close the sidebar and return focus to the selected card. */

function closeSidebar() {
    reportLayout.classList.remove("sidebar-open");

    detailSidebar.setAttribute("aria-hidden", "true");
    detailSidebar.inert = true;
    
    const selectedCard = Array.from(
        reportLayout.querySelectorAll("[data-finding-id]")
    ).find(
        (card) => card.dataset.findingId === selectedFindingId
    );

    reportLayout.querySelectorAll("[data-finding-id]").forEach((card) => {
        card.setAttribute("aria-pressed", "false");
    });

    if (selectedCard) {
    selectedCard.focus();
    } else if (sidebarReturnFocus?.isConnected) {
        sidebarReturnFocus.focus();
    }

    sidebarReturnFocus = null;
    sidebarMode = null;
    detailBackdrop.hidden = true;
    selectedFindingId = null;

}
const detailBackdrop = document.getElementById("detail-backdrop");

detailBackdrop.addEventListener("click", () => {
    if (window.matchMedia("(max-width: 760px)").matches) {
        closeSidebar();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Tab" && reportLayout.classList.contains("sidebar-open") &&
        window.matchMedia("(max-width: 760px)").matches) {
        const focusables = [...detailSidebar.querySelectorAll("button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex=-1])")].filter(el => !el.hidden);
        if (focusables.length) {
            const first = focusables[0], last = focusables[focusables.length - 1];
            if (event.shiftKey && (document.activeElement === first || !detailSidebar.contains(document.activeElement))) {
                event.preventDefault(); last.focus();
            } else if (!event.shiftKey && (document.activeElement === last || !detailSidebar.contains(document.activeElement))) {
                event.preventDefault(); first.focus();
            }
        }
    }
    if (
        event.key === "Escape" &&
        reportLayout.classList.contains("sidebar-open")
    ) {
        closeSidebar();
    }
});

/* Select a finding, highlight its card, and open its details. */

function selectFinding(findingId) {
    const finding = findings.find(
        (item) => item.id === findingId
    );

    if (!finding) {
        return;
    }

    selectedFindingId = findingId;
    sidebarMode = "finding";
    sidebarReturnFocus = findingsGrid.querySelector(`[data-finding-id="${findingId}"]`);

    reportLayout.querySelectorAll("[data-finding-id]").forEach(
        (card) => {
            card.setAttribute(
                "aria-pressed",
                String(card.dataset.findingId === findingId)
            );
        }
    );

    showFindingDetails(finding);
    openSidebar();
}


/* Run the browser-side inspection. */

async function runScan() {
    scanButton.disabled = true;
    reportStatus.textContent = "Scanning…";

    findingsGrid.replaceChildren();

    reportLayout.hidden = true;
    reportLayout.classList.remove("sidebar-open");
    detailBackdrop.hidden = true;
    sidebarMode = null;
    sidebarReturnFocus = null;
    detailSidebar.removeAttribute("role");
    detailSidebar.removeAttribute("aria-modal");

    detailSidebar.setAttribute("aria-hidden", "true");
    detailSidebar.inert = true;

    selectedFindingId = null;
    findings = [];
    actualFindings = [];

    let vpnDetectionResult = null;

    reportEmpty.hidden = false;
    reportEmpty.textContent =
        "Collecting browser observations…";

    try {
        ExposrVPN.beginScan();
        try {
            explanations = await loadExplanations();
        } catch (error) {
            console.warn(
                "Explanations unavailable; continuing without them:",
                error
            );

            explanations = {};
        }

        ExposrVPN.setExplanations(explanations);

        if (typeof detectBrowserSignals !== "function") {
            throw new Error(
                "Browser detector function is unavailable."
            );
        }

        
        const browserResults = detectBrowserSignals();
        const hardwareResults = completeHardwareInventory(await detectHardwareSignals());

        if (!Array.isArray(browserResults)) {
            throw new Error(
                "Browser detectors did not return a list."
            );
        }

        const userAgentFinding = browserResults.find(
            (finding) => finding.id === "browser_user_agent"
        );

        if (userAgentFinding) {
            userAgentFinding.browserIdentity =
                await identifyBrowserWithBrave(
                    userAgentFinding.value
            );
        }

        
        let ipFinding = {
            id: "ip_address",
            source: "server_connection",
            status: "unavailable",
            value: null
        };

        try {
            const ipResponse = await fetch("/api/ip");

            if (!ipResponse.ok) {
                throw new Error(
                    `IP endpoint returned HTTP ${ipResponse.status}`
                );
            }

            const result = await ipResponse.json();

            const validIpResponse =
                result !== null &&
                typeof result === "object" &&
                !Array.isArray(result) &&
                result.id === "ip_address" &&
                result.source === "server_connection" &&
                ["available", "unavailable"].includes(result.status) &&
                (
                    result.status === "unavailable"
                        ? result.value === null ||
                        result.value === ""
                        : typeof result.value === "string" &&
                        result.value.trim().length > 0
                );

            if (!validIpResponse) {
                throw new Error("IP endpoint returned an invalid response.");
            }

            ipFinding = result;
        } catch (error) {
            console.warn(
                "IP observation unavailable; continuing with browser findings:",
                error
            );
        }

        let ispFinding = {
            id: "isp_information",
            source: "external_ip_intelligence",
            status: "unavailable",
            value: null,
            details: null
        };

        try {
            const ispResponse = await fetch("/api/isp");

            if (!ispResponse.ok) {
                throw new Error(
                    `ISP endpoint returned HTTP ${ispResponse.status}`
                );
            }

            const result = await ispResponse.json();

            const validIspResponse =
                result !== null &&
                typeof result === "object" &&
                !Array.isArray(result) &&
                result.id === "isp_information" &&
                result.source === "external_ip_intelligence" &&
                ["available", "unavailable"].includes(result.status) &&
                (
                    result.status === "unavailable"
                        ? result.value === null || result.value === ""
                        : typeof result.value === "string" &&
                        result.value.trim().length > 0
                );

            if (!validIspResponse) {
                throw new Error("ISP endpoint returned an invalid response.");
            }

            ispFinding = result;

        } catch (error) {
            console.warn(
                "ISP information unavailable; continuing with other findings:",
                error
            );
        }

       // Retrieve VPN detection information.
        try {

            const vpnResponse = await fetch("/api/vpn");

            if (!vpnResponse.ok) {
                throw new Error(
                    `VPN endpoint returned HTTP ${vpnResponse.status}`
                );
            }

            const result = await vpnResponse.json();

            const validResponse =
                result !== null &&
                typeof result === "object" &&
                !Array.isArray(result) &&
                result.id === "vpn_detection" &&
                ["layer3_intel_open_api", "multi_provider_ip_intelligence"].includes(result.source) &&
                ["available", "unavailable"].includes(result.status);

            if (!validResponse) {
                throw new Error("Invalid VPN detection response.");
            }

            if (result.status === "available") {

                const details = result.details;
                const flags = details?.flags;

                if (
                    !details ||
                    typeof details.vpn_detected !== "boolean" ||
                    !flags ||
                    typeof flags.vpn !== "boolean" ||
                    details.vpn_detected !== flags.vpn
                ) {
                    throw new Error("Invalid VPN detection details.");
                }
            }

            vpnDetectionResult = result;

        } catch (error) {

            console.warn(
                "VPN detection unavailable; continuing with the scan:",
                error
            );

            vpnDetectionResult = null;
        }

        actualFindings = [
        ipFinding,
        ispFinding,
        ...browserResults,
        ...hardwareResults
    ];

    ExposrVPN.setDetection(vpnDetectionResult);
    permissionBaseFindings.clear();
    for (const item of actualFindings) {
        if (permissionFindingNames[item.id]) permissionBaseFindings.set(item.id, {...item});
    }
    const permissionResults = window.ExposrPermissionTests?.getFindings() || [];
    const overrideIds = new Set(permissionResults.map(item => item.id));
    actualFindings = [...actualFindings.filter(item => !overrideIds.has(item.id)), ...permissionResults];
    refreshDisplayedFindings();

    reportEmpty.hidden = findings.length > 0;
    reportLayout.hidden = findings.length === 0;

    if (findings.length === 0) {
        reportEmpty.textContent =
            "No observations were returned by the scanner.";
    }
    } catch (error) {
        ExposrVPN.setDetection(null);
        console.error("Exposr scan failed:", error);

        reportLayout.hidden = true;
        reportEmpty.hidden = false;

        reportEmpty.textContent =
            "Exposr could not complete the scan. Please refresh the page and try again.";

        reportStatus.textContent = "Unable to complete";
    } finally {
        scanButton.disabled = false;
    }
}

scanButton.addEventListener("click", runScan);

closeSidebarButton.addEventListener(
    "click",
    closeSidebar
);

ExposrVPN.init({
    onFindingsChange: refreshDisplayedFindings,
    onOpenDetails: showVpnDetails
});

runScan();