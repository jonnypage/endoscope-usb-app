const {
  withAndroidManifest,
  withDangerousMod,
  withGradleProperties,
  withProjectBuildGradle,
  AndroidConfig,
} = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const DEVICE_FILTER_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <!-- UVC Interface Association Descriptor (most USB endoscopes & webcams) -->
  <usb-device class="239" subclass="2" />
  <!-- Direct USB Video Class devices -->
  <usb-device class="14" />
</resources>
`;

/**
 * Expo config plugin to configure Android USB Host support, CAMERA permission,
 * USB device attachment intent filtering, minSdkVersion 26 (matching 16KB UVC libs),
 * and the local 16KB-aligned UVCCamera Maven repository.
 */
function withUsbCamera(config) {
  config = AndroidConfig.Permissions.withPermissions(config, [
    'android.permission.CAMERA',
  ]);

  config = withGradleProperties(config, (gradlePropsConfig) => {
    const props = gradlePropsConfig.modResults;
    const key = 'android.minSdkVersion';
    const existing = props.find((item) => item.type === 'property' && item.key === key);
    if (existing) {
      existing.value = '26';
    } else {
      props.push({ type: 'property', key, value: '26' });
    }
    return gradlePropsConfig;
  });

  config = withProjectBuildGradle(config, (buildGradleConfig) => {
    const localMavenLine = `    maven { url uri("\${rootProject.projectDir}/../modules/uvc-camera/android/m2") }`;
    if (!buildGradleConfig.modResults.contents.includes('modules/uvc-camera/android/m2')) {
      buildGradleConfig.modResults.contents = buildGradleConfig.modResults.contents.replace(
        "maven { url 'https://www.jitpack.io' }",
        `maven { url 'https://www.jitpack.io' }\n${localMavenLine}`
      );
    }
    return buildGradleConfig;
  });

  config = withAndroidManifest(config, (manifestConfig) => {
    const manifest = manifestConfig.modResults.manifest;

    // Declare optional USB host & camera hardware features so Google Play / Android
    // knows we use USB Host without blocking devices that report capabilities dynamically.
    manifest['uses-feature'] = manifest['uses-feature'] || [];
    const ensureFeature = (name, required) => {
      const existing = manifest['uses-feature'].find(
        (item) => item.$?.['android:name'] === name
      );
      if (!existing) {
        manifest['uses-feature'].push({
          $: {
            'android:name': name,
            'android:required': String(required),
          },
        });
      }
    };
    ensureFeature('android.hardware.usb.host', false);
    ensureFeature('android.hardware.camera.any', false);

    // Add USB_DEVICE_ATTACHED intent-filter + device_filter meta-data to main activity
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      manifestConfig.modResults
    );
    const mainActivity = application.activity?.find(
      (activity) => activity.$?.['android:name'] === '.MainActivity'
    );

    if (mainActivity) {
      mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];
      const hasUsbIntent = mainActivity['intent-filter'].some((filter) =>
        filter.action?.some(
          (a) => a.$?.['android:name'] === 'android.hardware.usb.action.USB_DEVICE_ATTACHED'
        )
      );
      if (!hasUsbIntent) {
        mainActivity['intent-filter'].push({
          action: [
            { $: { 'android:name': 'android.hardware.usb.action.USB_DEVICE_ATTACHED' } },
          ],
        });
      }

      mainActivity['meta-data'] = mainActivity['meta-data'] || [];
      const hasUsbMeta = mainActivity['meta-data'].some(
        (meta) => meta.$?.['android:name'] === 'android.hardware.usb.action.USB_DEVICE_ATTACHED'
      );
      if (!hasUsbMeta) {
        mainActivity['meta-data'].push({
          $: {
            'android:name': 'android.hardware.usb.action.USB_DEVICE_ATTACHED',
            'android:resource': '@xml/device_filter',
          },
        });
      }
    }

    return manifestConfig;
  });

  // Write res/xml/device_filter.xml during prebuild
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(path.join(xmlDir, 'device_filter.xml'), DEVICE_FILTER_XML, 'utf8');
      return modConfig;
    },
  ]);

  return config;
}

module.exports = withUsbCamera;
