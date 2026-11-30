"use strict";

window.ExposrPermissions = (() => {
    const VERSION = "2.1.0";
    const names = ["camera", "microphone", "geolocation", "notifications"];
    const labels = {camera:"Camera", microphone:"Microphone", geolocation:"Location", notifications:"Notifications"};
    const icons = {};
    const states = Object.fromEntries(names.map(n => [n, "unknown"]));
    const subscriptions = new Map();
    const $ = id => document.getElementById(id);
    let current = null;
    let lastTrigger = null;
    let initialized = false;
    let requestBusy = false;

    function normalize(s) {return ["granted", "denied", "prompt"].includes(s) ? s : "unknown";}
    function render(name) {
        const icon = icons[name];
        if (!icon) return;
        const state = states[name];
        icon.dataset.permissionState = state;
        icon.setAttribute("aria-label", `${labels[name]} permission: ${state}`);
        icon.title = `${labels[name]}: ${state}`;
        const mark = icon.querySelector(".permission-icon-status");
        if (mark) mark.textContent = state === "unknown" ? "?" : "";
    }
    function update(name, state) {
        const previous = states[name];
        states[name] = normalize(state);
        if (previous === "granted" && ["prompt", "denied"].includes(states[name])) {
            window.ExposrPermissionTests?.invalidate?.(name);
        }
        render(name);
        if (current === name) updatePanel();
    }
    async function observe(name) {
        if (name === "notifications" && typeof Notification !== "undefined")
            update(name, Notification.permission === "default" ? "prompt" : Notification.permission);
        if (!navigator.permissions?.query) return;
        try {
            const result = await navigator.permissions.query({name});
            update(name, result.state);
            if (!subscriptions.has(name)) {
                const listener = () => update(name, result.state);
                result.addEventListener("change", listener);
                subscriptions.set(name, {result, listener});
            }
        } catch { /* Unknown does not mean denied. */ }
    }
    function identified(name) {
        const tests = window.ExposrPermissionTests;
        const id = tests?.ids?.[name];
        return Boolean(id && tests?.getFindings?.().some(f => f.id === id && f.status === "available"));
    }
    function updatePanel() {
        if (!current) return;
        const status = $("permission-popover-status");
        const request = $("permission-popover-request");
        const description = $("permission-popover-description");
        if (!status || !request || !description) return;
        const state = states[current];
        const found = identified(current);
        const namesForState = {granted:"Granted", denied:"Denied", prompt:"Not granted", unknown:"Unknown"};
        status.textContent = `Browser permission: ${namesForState[state]}`;
        request.hidden = found || state === "denied";
        request.disabled = requestBusy;
        request.textContent = requestBusy ? "Requesting…" : state === "granted"
            ? `Inspect ${labels[current].toLowerCase()}` : `Request ${labels[current].toLowerCase()} access`;
        description.textContent = found
            ? "Information already collected. Select the finding to see its details."
            : state === "denied"
                ? "Access is blocked. Change this permission in your browser's site settings."
                : "Access is requested only after your action. Exposr does not record or upload captured media.";
    }
    function setGuideOpen(open) {
        const guide = $("permission-guide");
        const toggle = $("permission-guide-toggle");
        if (!guide || !toggle) return;
        guide.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
    }
    function populateGuide() {
        const steps = $("permission-guide-steps");
        if (!steps || !current) return;
        steps.replaceChildren();
        for (const text of [
            "Open the site-controls icon beside the browser address bar.",
            "Choose Site settings or Permissions.",
            `Find ${labels[current]} in the permissions list.`,
            "Choose Allow, Block, or Ask, as supported by your browser.",
            "Return to Exposr and refresh the permission state if necessary."
        ]) {
            const li = document.createElement("li");
            li.textContent = text;
            steps.appendChild(li);
        }
    }
    function closePanel() {
        const panel = $("permission-popover");
        if (!panel) return;
        panel.hidden = true;
        setGuideOpen(false);
        current = null;
        lastTrigger?.focus();
        lastTrigger = null;
    }
    function openPanel(name) {
        const panel = $("permission-popover");
        const title = $("permission-popover-title");
        if (!panel || !title) return;
        current = name;
        lastTrigger = icons[name];
        title.textContent = labels[name];
        setGuideOpen(false);
        populateGuide();
        panel.hidden = false;
        updatePanel();
        observe(name);
        $("permission-popover-close")?.focus();
    }
    function setupControls() {
        const panel = $("permission-popover");
        const request = $("permission-popover-request");
        const clear = $("permission-popover-clear");
        const close = $("permission-popover-close");
        const guideToggle = $("permission-guide-toggle");
        const guideClose = $("permission-guide-close");
        if (![panel, request, clear, close, guideToggle, guideClose, $("permission-guide"), $("permission-guide-steps")].every(Boolean)) {
            console.error("Exposr: Permission popover elements missing.");
            return;
        }
        for (const name of names) icons[name]?.addEventListener("click", () => {
            if (current === name && !panel.hidden) closePanel();
            else openPanel(name);
        });
        close.addEventListener("click", closePanel);
        guideToggle.addEventListener("click", e => {
            e.preventDefault();
            setGuideOpen($("permission-guide").hidden);
        });
        guideClose.addEventListener("click", () => {setGuideOpen(false); guideToggle.focus();});
        request.addEventListener("click", async () => {
            if (!current || requestBusy) return;
            const name = current;
            const tests = window.ExposrPermissionTests;
            if (typeof tests?.request !== "function") {
                $("permission-popover-status").textContent = "Permission test module unavailable.";
                return;
            }
            requestBusy = true;
            updatePanel();
            $("permission-popover-status").textContent = "Waiting for browser response…";
            let failure = null;
            try {await tests.request(name);}
            catch (error) {failure = `Access not obtained: ${error?.message || "Request failed"}`;}
            finally {
                requestBusy = false;
                await observe(name);
                if (current === name) {
                    updatePanel();
                    if (failure) $("permission-popover-status").textContent = failure;
                }
            }
        });
        clear.addEventListener("click", () => {
            window.ExposrPermissionTests?.clear?.();
            updatePanel();
            $("permission-popover-status").textContent = "Displayed results cleared. Browser permissions unchanged.";
        });
        document.addEventListener("keydown", e => {
            if (e.key === "Escape" && !panel.hidden) closePanel();
        });
        document.addEventListener("pointerdown", e => {
            if (panel.hidden) return;
            if (panel.contains(e.target) || names.some(n => icons[n]?.contains(e.target))) return;
            closePanel();
        });
    }
    function init() {
        if (initialized) return;
        const root = $("permission-monitor");
        if (!root) return;
        initialized = true;
        for (const name of names) {
            icons[name] = root.querySelector(`[data-permission-name="${name}"]`);
            render(name);
            observe(name);
        }
        setupControls();
        document.addEventListener("visibilitychange", () => {if (!document.hidden) refresh();});
    }
    function refresh() {return Promise.all(names.map(observe));}
    return {VERSION, init, refresh, getStates: () => ({...states})};
})();
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => window.ExposrPermissions.init(), {once:true});
} else {
    window.ExposrPermissions.init();
}
