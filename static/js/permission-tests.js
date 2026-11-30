"use strict";
window.ExposrPermissionTests = (() => {
    const VERSION = "2.3.0";

    const ids = {
        camera: "protected_camera",
        microphone: "protected_microphone",
        geolocation: "permission_geolocation",
        notifications: "permission_notifications"
    };

    const results = new Map();
    const inFlight = new Map();
    let onChange = () => {};

    function getFindings() {
        return [...results.values()].map(finding => ({
            ...finding,
            details: finding.details
                ? { ...finding.details }
                : undefined
        }));
    }

    function emit() {
        onChange(getFindings());
        window.ExposrPermissions?.refresh?.();
    }

    function invalidate(name) {
        if (!Object.prototype.hasOwnProperty.call(ids, name)) return;
        if (results.delete(ids[name])) emit();
    }

    function clear() {
        results.clear();
        emit();
    }

    function store(name, value, details = {}) {
        const finding = {
            id: ids[name],
            source: "user_initiated_permission_test",
            status: "available",
            value,
            details
        };

        results.set(ids[name], finding);
        emit();

        return value;
    }

    function ensure(name) {
        if (!Object.prototype.hasOwnProperty.call(ids, name)) {
            throw new Error("Unsupported permission test.");
        }

        if (!window.isSecureContext) {
            throw new Error(
                "This test requires HTTPS or localhost."
            );
        }
    }
    async function requestMedia(name) {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
                "Media capture is unsupported in this browser."
            );
        }

        const constraints = name === "camera"
            ? { video: true }
            : { audio: true };

        const stream =
            await navigator.mediaDevices.getUserMedia(
                constraints
            );

        try {
            const track = stream.getTracks()[0];

            if (!track) {
                throw new Error(
                    "No media track was returned."
                );
            }

            const settings = track.getSettings?.() || {};
            const capabilities =
                track.getCapabilities?.() || {};

            const label = track.label ||
                `${name === "camera" ? "Camera" : "Microphone"} accessible`;

            const details = {
                kind: name,
                deviceLabel: track.label || null,
                settings: {
                    width: settings.width ?? null,
                    height: settings.height ?? null,
                    frameRate: settings.frameRate ?? null,
                    sampleRate: settings.sampleRate ?? null,
                    channelCount: settings.channelCount ?? null,
                    echoCancellation:
                        settings.echoCancellation ?? null,
                    noiseSuppression:
                        settings.noiseSuppression ?? null
                },
                capabilitiesAvailable:
                    Object.keys(capabilities).length > 0
            };

            return store(name, label, details);

        } finally {
            // Stop every acquired track, even if inspection fails.
            stream.getTracks().forEach(track => {
                track.stop();
            });
        }
    }
    async function requestLocation() {
        if (!navigator.geolocation) {
            throw new Error(
                "Geolocation is unsupported in this browser."
            );
        }

        const position = await new Promise(
            (resolve, reject) => {
                navigator.geolocation.getCurrentPosition(
                    resolve,
                    reject,
                    {
                        enableHighAccuracy: false,
                        timeout: 12000,
                        maximumAge: 0
                    }
                );
            }
        );

        const {
            latitude,
            longitude,
            accuracy
        } = position.coords;

        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude)
        ) {
            throw new Error(
                "The browser did not return valid coordinates."
            );
        }

        const accuracyText = Number.isFinite(accuracy)
            ? ` (±${Math.round(accuracy)} m)`
            : "";

        return store(
            "geolocation",
            `${latitude.toFixed(5)}, ${longitude.toFixed(5)}${accuracyText}`,
            {
                latitude,
                longitude,
                accuracy_m: Number.isFinite(accuracy)
                    ? Math.round(accuracy)
                    : null
            }
        );
    }
    
async function requestNotifications() {
    if (
        typeof Notification === "undefined" ||
        typeof Notification.requestPermission !== "function"
    ) {
        throw new Error(
            "Notifications are unsupported in this browser."
        );
    }

    const state = await Notification.requestPermission();

    if (state === "granted") {
        return store(
            "notifications",
            "Notifications allowed",
            { permission: "granted" }
        );
    }

    results.delete(ids.notifications);
    emit();

    if (state === "denied") {
        const error = new Error(
            "Notification permission was denied."
        );
        error.name = "NotAllowedError";
        throw error;
    }

    const error = new Error(
        "Notification permission was not granted."
    );
    error.name = "AbortError";
    throw error;
}

    async function performRequest(name) {
        ensure(name);
        if (results.has(ids[name])) {
            return results.get(ids[name]).value;
        }

        switch (name) {
            case "camera":
            case "microphone":
                return requestMedia(name);

            case "geolocation":
                return requestLocation();

            case "notifications":
                return requestNotifications();

            default:
                throw new Error(
                    "Unsupported permission test."
                );
        }
    }

    function request(name) {
        ensure(name);
        if (inFlight.has(name)) return inFlight.get(name);
        const promise = performRequest(name).finally(() => inFlight.delete(name));
        inFlight.set(name, promise);
        return promise;
    }

    return {
        VERSION,
        invalidate,
        ids,
        request,
        clear,
        getFindings,

        setOnChange(callback) {
            onChange =
                typeof callback === "function"
                    ? callback
                    : () => {};
        }
    };
})();
