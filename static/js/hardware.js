"use strict";
async function detectHardwareSignals() {
    const results = [];
    function add(id, value, source = "browser_api") {
        results.push({id, source, status: value === null || value === undefined ? "unavailable" : "available", value: value ?? null});
    }
    function read(id, fn) { try { add(id, fn()); } catch { add(id, null); } }
    read("hardware_cpu_cores", () => Number.isFinite(navigator.hardwareConcurrency) ? navigator.hardwareConcurrency : null);
    read("hardware_memory", () => Number.isFinite(navigator.deviceMemory) ? `${navigator.deviceMemory} GB (approximate)` : null);
    read("hardware_available_screen", () => `${screen.availWidth} × ${screen.availHeight}`);
    read("hardware_color_depth", () => Number.isFinite(screen.colorDepth) ? `${screen.colorDepth} bits` : null);
    read("hardware_orientation", () => screen.orientation?.type ?? null);
    read("hardware_touch_points", () => Number.isFinite(navigator.maxTouchPoints) ? navigator.maxTouchPoints : null);
    read("hardware_pointer", () => matchMedia("(pointer: fine)").matches ? "Fine" : matchMedia("(pointer: coarse)").matches ? "Coarse" : "None/unknown");
    read("hardware_hover", () => matchMedia("(hover: hover)").matches ? "Supported" : "Not reported");
    read("hardware_color_gamut", () => matchMedia("(color-gamut: rec2020)").matches ? "Rec. 2020" : matchMedia("(color-gamut: p3)").matches ? "P3" : matchMedia("(color-gamut: srgb)").matches ? "sRGB" : "Unknown");
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    read("hardware_connection_type", () => connection?.effectiveType ?? null);
    read("hardware_downlink", () => Number.isFinite(connection?.downlink) ? `${connection.downlink} Mbps (estimate)` : null);
    read("hardware_rtt", () => Number.isFinite(connection?.rtt) ? `${connection.rtt} ms (estimate)` : null);
    read("hardware_save_data", () => typeof connection?.saveData === "boolean" ? (connection.saveData ? "Enabled" : "Disabled") : null);
    // WebGL is a permissionless active capability check, not a passive property read.
    try {
        const canvas = document.createElement("canvas");
        const gl = canvas.getContext("webgl", {powerPreference:"low-power"});
        if (gl) {
            add("hardware_webgl_vendor", gl.getParameter(gl.VENDOR), "active_browser_test");
            add("hardware_webgl_renderer", gl.getParameter(gl.RENDERER), "active_browser_test");
            add("hardware_webgl_version", gl.getParameter(gl.VERSION), "active_browser_test");
            add("hardware_webgl_max_texture", gl.getParameter(gl.MAX_TEXTURE_SIZE), "active_browser_test");
            add("hardware_webgl_extensions", gl.getSupportedExtensions()?.length ?? null, "active_browser_test");
            const debug = gl.getExtension("WEBGL_debug_renderer_info");
            add("hardware_webgl_debug_vendor", debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : null, "active_browser_test");
            add("hardware_webgl_debug_renderer", debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null, "active_browser_test");
            gl.getExtension("WEBGL_lose_context")?.loseContext();
        } else {
            add("hardware_webgl_vendor", null, "active_browser_test");
            add("hardware_webgl_renderer", null, "active_browser_test");
            for (const id of ["hardware_webgl_version", "hardware_webgl_max_texture", "hardware_webgl_extensions", "hardware_webgl_debug_vendor", "hardware_webgl_debug_renderer"]) add(id, null, "active_browser_test");
        }
    } catch {
        add("hardware_webgl_vendor", null, "active_browser_test");
        add("hardware_webgl_renderer", null, "active_browser_test");
            for (const id of ["hardware_webgl_version", "hardware_webgl_max_texture", "hardware_webgl_extensions", "hardware_webgl_debug_vendor", "hardware_webgl_debug_renderer"]) add(id, null, "active_browser_test");
    }
    read("hardware_any_pointer", () => matchMedia("(any-pointer: fine)").matches ? "Yes" : "No");
    read("hardware_any_hover", () => matchMedia("(any-hover: hover)").matches ? "Yes" : "No");
    read("hardware_hdr", () => matchMedia("(dynamic-range: high)").matches ? "Supported" : "Not reported");
    read("hardware_reduced_motion", () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "Reduce" : "No preference");
    read("hardware_contrast", () => matchMedia("(prefers-contrast: more)").matches ? "More" : matchMedia("(prefers-contrast: less)").matches ? "Less" : matchMedia("(prefers-contrast: custom)").matches ? "Custom" : "No preference");
    read("hardware_online", () => typeof navigator.onLine === "boolean" ? (navigator.onLine ? "Online (browser hint)" : "Offline (browser hint)") : null);
    read("hardware_wasm", () => typeof WebAssembly === "object" ? "Supported" : "Not supported");
    read("hardware_heap_limit", () => Number.isFinite(performance.memory?.jsHeapSizeLimit) ? `${Math.round(performance.memory.jsHeapSizeLimit / 1048576)} MiB` : null);
    read("hardware_heap_used", () => Number.isFinite(performance.memory?.usedJSHeapSize) ? `${Math.round(performance.memory.usedJSHeapSize / 1048576)} MiB` : null);
    // Minimal SIMD feature-validation module: no benchmark or workload is run.
    try {
        const simdModule = new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,7,5,1,1,102,0,0,10,8,1,6,0,65,0,253,15,11]);
        add("hardware_wasm_simd", typeof WebAssembly?.validate === "function" ? (WebAssembly.validate(simdModule) ? "Supported" : "Not reported") : null, "active_browser_test");
    } catch { add("hardware_wasm_simd", null, "active_browser_test"); }
    if (navigator.storage?.estimate) {
        try {
            const storage = await Promise.race([navigator.storage.estimate(), new Promise((_,reject)=>setTimeout(()=>reject(new Error("timeout")),1500))]);
            add("hardware_storage_quota", Number.isFinite(storage.quota) ? `${Math.round(storage.quota / 1048576)} MiB (estimate)` : null, "active_browser_test");
            add("hardware_storage_usage", Number.isFinite(storage.usage) ? `${Math.round(storage.usage / 1048576)} MiB (estimate)` : null, "active_browser_test");
        } catch { add("hardware_storage_quota", null, "active_browser_test"); add("hardware_storage_usage", null, "active_browser_test"); }
    }
    if (navigator.storage?.persisted) {
        try { add("hardware_storage_persisted", await Promise.race([navigator.storage.persisted(),new Promise((_,reject)=>setTimeout(()=>reject(new Error("timeout")),1500))]) ? "Yes" : "No", "active_browser_test"); }
        catch { add("hardware_storage_persisted", null, "active_browser_test"); }
    }
    const batteryIds = ["hardware_battery_level", "hardware_charging", "hardware_charge_time", "hardware_discharge_time"];
    if (typeof navigator.getBattery === "function") {
        try {
            const battery = await Promise.race([navigator.getBattery(), new Promise((_, reject) => setTimeout(() => reject(new Error("Battery timeout")), 1200))]);
            add("hardware_battery_level", Number.isFinite(battery.level) ? `${Math.round(battery.level * 100)}%` : null);
            add("hardware_charging", typeof battery.charging === "boolean" ? (battery.charging ? "Charging" : "Not charging") : null);
            add("hardware_charge_time", Number.isFinite(battery.chargingTime) ? `${Math.round(battery.chargingTime / 60)} min (estimate)` : null);
            add("hardware_discharge_time", Number.isFinite(battery.dischargingTime) ? `${Math.round(battery.dischargingTime / 60)} min (estimate)` : null);
        } catch { for (const id of batteryIds) add(id, null); }
    } else { for (const id of batteryIds) add(id, null); }
    return results;
}
