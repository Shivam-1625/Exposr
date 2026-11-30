const EXPOSR_HARDWARE_REGISTRY = [
  {
    "id": "hardware_cpu_cores",
    "title": "Reported logical processors",
    "method": "passive",
    "description": "Reported logical processor concurrency, not a CPU model.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_memory",
    "title": "Approximate device memory",
    "method": "passive",
    "description": "Coarse browser-reported RAM estimate, not guaranteed physical RAM.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_battery_level",
    "title": "Battery level",
    "method": "passive",
    "description": "Battery API may be unavailable or privacy-restricted.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_charging",
    "title": "Charging status",
    "method": "passive",
    "description": "Charging state does not reliably indicate whether a charger is plugged in.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_charge_time",
    "title": "Estimated charging time",
    "method": "passive",
    "description": "An infinite estimate is unavailable, not zero.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_discharge_time",
    "title": "Estimated discharging time",
    "method": "passive",
    "description": "An infinite estimate is unavailable, not zero.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_webgl_vendor",
    "title": "WebGL vendor",
    "method": "active",
    "description": "Generic vendor string may not identify physical GPU.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_webgl_renderer",
    "title": "WebGL renderer",
    "method": "active",
    "description": "Generic renderer string may not identify physical GPU.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_webgl_debug_vendor",
    "title": "WebGL unmasked vendor",
    "method": "active",
    "description": "May reveal a more specific graphics vendor when browser permits.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_webgl_debug_renderer",
    "title": "WebGL unmasked renderer",
    "method": "active",
    "description": "May reveal GPU details when browser permits; may be masked.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_webgl_version",
    "title": "WebGL version",
    "method": "active",
    "description": "Reports the graphics API implementation, not exact hardware.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_webgl_max_texture",
    "title": "Maximum WebGL texture size",
    "method": "active",
    "description": "Capability limit of the current WebGL implementation.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_webgl_extensions",
    "title": "WebGL extension count",
    "method": "active",
    "description": "Number of reported supported WebGL extensions.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_wasm",
    "title": "WebAssembly support",
    "method": "passive",
    "description": "Indicates browser runtime capability, not CPU model.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_wasm_simd",
    "title": "WebAssembly SIMD support",
    "method": "active",
    "description": "Indicates SIMD feature support in the browser runtime.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_heap_limit",
    "title": "JavaScript heap size limit",
    "method": "passive",
    "description": "Browser runtime heap limit, not total installed RAM.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_heap_used",
    "title": "JavaScript heap used",
    "method": "passive",
    "description": "Approximate JS heap use for the current page; may vary.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_storage_quota",
    "title": "Estimated origin storage quota",
    "method": "active",
    "description": "Origin quota estimate is not free disk space.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_storage_usage",
    "title": "Estimated origin storage usage",
    "method": "active",
    "description": "Browser-managed origin storage estimate, not whole-device usage.",
    "group": "Hardware intelligence"
  },
  {
    "id": "hardware_storage_persisted",
    "title": "Persistent origin storage",
    "method": "active",
    "description": "Whether this origin has persistent storage status.",
    "group": "Hardware intelligence"
  },
  {
    "id": "screen_dimensions",
    "title": "Screen dimensions",
    "method": "passive",
    "description": "CSS-pixel screen dimensions.",
    "group": "Display and input"
  },
  {
    "id": "viewport_dimensions",
    "title": "Viewport dimensions",
    "method": "passive",
    "description": "Current webpage viewport size.",
    "group": "Display and input"
  },
  {
    "id": "device_pixel_ratio",
    "title": "Device pixel ratio",
    "method": "passive",
    "description": "Ratio of device to CSS pixels.",
    "group": "Display and input"
  },
  {
    "id": "hardware_available_screen",
    "title": "Available screen area",
    "method": "passive",
    "description": "Browser-reported usable screen area.",
    "group": "Display and input"
  },
  {
    "id": "hardware_color_depth",
    "title": "Color depth",
    "method": "passive",
    "description": "Browser-reported display color depth.",
    "group": "Display and input"
  },
  {
    "id": "hardware_orientation",
    "title": "Screen orientation",
    "method": "passive",
    "description": "Browser-reported screen orientation.",
    "group": "Display and input"
  },
  {
    "id": "hardware_touch_points",
    "title": "Maximum touch points",
    "method": "passive",
    "description": "Reported maximum concurrent touch points.",
    "group": "Display and input"
  },
  {
    "id": "hardware_pointer",
    "title": "Primary pointer type",
    "method": "passive",
    "description": "Browser-reported primary pointer capability.",
    "group": "Display and input"
  },
  {
    "id": "hardware_hover",
    "title": "Hover support",
    "method": "passive",
    "description": "Primary input hover capability.",
    "group": "Display and input"
  },
  {
    "id": "hardware_color_gamut",
    "title": "Color gamut",
    "method": "passive",
    "description": "CSS color gamut media query.",
    "group": "Display and input"
  },
  {
    "id": "hardware_any_pointer",
    "title": "Any fine pointer available",
    "method": "passive",
    "description": "Whether any input supports a fine pointer.",
    "group": "Display and input"
  },
  {
    "id": "hardware_any_hover",
    "title": "Any hover-capable input",
    "method": "passive",
    "description": "Whether any input supports hover.",
    "group": "Display and input"
  },
  {
    "id": "hardware_hdr",
    "title": "HDR dynamic range",
    "method": "passive",
    "description": "Whether browser reports high dynamic range support.",
    "group": "Display and input"
  },
  {
    "id": "hardware_reduced_motion",
    "title": "Reduced motion preference",
    "method": "passive",
    "description": "User/browser accessibility preference.",
    "group": "Display and input"
  },
  {
    "id": "hardware_contrast",
    "title": "Contrast preference",
    "method": "passive",
    "description": "Browser-reported contrast preference.",
    "group": "Display and input"
  },
  {
    "id": "hardware_connection_type",
    "title": "Effective connection type",
    "method": "passive",
    "description": "Performance class such as 4g, not actual Wi-Fi/cellular technology.",
    "group": "Connection capabilities"
  },
  {
    "id": "hardware_downlink",
    "title": "Estimated downlink",
    "method": "passive",
    "description": "Rounded browser estimate, not a speed test.",
    "group": "Connection capabilities"
  },
  {
    "id": "hardware_rtt",
    "title": "Estimated RTT",
    "method": "passive",
    "description": "Rounded browser estimate, not ping to Exposr.",
    "group": "Connection capabilities"
  },
  {
    "id": "hardware_save_data",
    "title": "Data saver preference",
    "method": "passive",
    "description": "Browser-reported data saver preference.",
    "group": "Connection capabilities"
  },
  {
    "id": "hardware_online",
    "title": "Browser online status",
    "method": "passive",
    "description": "Connectivity hint, not proof that the internet is reachable.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_cpu_model",
    "title": "Exact CPU model",
    "method": "protected",
    "description": "No standard permissionless browser API exposes the exact CPU model.",
    "group": "Hardware intelligence"
  },
  {
    "id": "protected_cpu_temperature",
    "title": "CPU temperature",
    "method": "protected",
    "description": "Not available to ordinary webpage JavaScript.",
    "group": "Hardware intelligence"
  },
  {
    "id": "protected_ram_modules",
    "title": "Physical RAM module details",
    "method": "protected",
    "description": "Not exposed by standard web APIs.",
    "group": "Hardware intelligence"
  },
  {
    "id": "protected_motherboard_serial",
    "title": "Motherboard serial number",
    "method": "protected",
    "description": "Not exposed by standard web APIs.",
    "group": "Hardware intelligence"
  },
  {
    "id": "protected_disk_serial",
    "title": "Disk serial number",
    "method": "protected",
    "description": "Not exposed by standard web APIs.",
    "group": "Hardware intelligence"
  },
  {
    "id": "protected_battery_health",
    "title": "Battery health and cycle count",
    "method": "protected",
    "description": "Not exposed by the standard Battery Status API.",
    "group": "Hardware intelligence"
  },
  {
    "id": "protected_wifi_ssid",
    "title": "Wi-Fi network name (SSID)",
    "method": "protected",
    "description": "Not exposed to ordinary webpages by standard browser APIs.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_wifi_frequency",
    "title": "Wi-Fi band and link speed",
    "method": "protected",
    "description": "Not exposed by standard browser APIs.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_wifi_signal",
    "title": "Wi-Fi signal strength",
    "method": "protected",
    "description": "Not exposed by standard browser APIs.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_wifi_security",
    "title": "Wi-Fi security protocol",
    "method": "protected",
    "description": "Not exposed by standard browser APIs.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_mac",
    "title": "Network adapter MAC address",
    "method": "protected",
    "description": "Not exposed by standard browser APIs.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_gateway",
    "title": "Local gateway and subnet",
    "method": "protected",
    "description": "Not directly available through standard browser APIs.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_dns",
    "title": "Configured DNS server addresses",
    "method": "protected",
    "description": "Not directly available through standard browser APIs.",
    "group": "Connection capabilities"
  },
  {
    "id": "protected_camera",
    "title": "Camera device access",
    "method": "permission",
    "description": "Camera capture requires user permission.",
    "group": "Hardware intelligence"
  },
  {
    "id": "protected_microphone",
    "title": "Microphone device access",
    "method": "permission",
    "description": "Microphone capture requires user permission.",
    "group": "Hardware intelligence"
  }
];
