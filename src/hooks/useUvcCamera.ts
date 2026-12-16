import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import {
  UvcCamera,
  type ResizeMode,
  type ResolutionOption,
  type RotationDegrees,
  type UsbDeviceInfo,
  type UvcCameraState,
} from '../../modules/uvc-camera/src';
import type { CapturedItem } from '../components/CapturePreviewModal';

const INITIAL_STATE: UvcCameraState = {
  connectionState: 'disconnected',
  statusMessage: 'Waiting for USB camera',
  isConnected: false,
  isRecording: false,
  deviceName: null,
  productName: null,
  deviceId: null,
  width: 1280,
  height: 720,
  frameFormat: 1,
  supportedResolutions: [],
  controls: [],
  autoFocusSupported: false,
  autoFocusEnabled: false,
};

export function useUvcCamera() {
  const [cameraState, setCameraState] = useState<UvcCameraState>(INITIAL_STATE);
  const [devices, setDevices] = useState<UsbDeviceInfo[]>([]);
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean>(
    Platform.OS !== 'android'
  );
  const [usbHostSupported, setUsbHostSupported] = useState<boolean>(true);
  const [recordingMs, setRecordingMs] = useState<number>(0);

  const [rotation, setRotation] = useState<RotationDegrees>(0);
  const [mirrorHorizontal, setMirrorHorizontal] = useState<boolean>(false);
  const [mirrorVertical, setMirrorVertical] = useState<boolean>(false);
  const [resizeMode, setResizeMode] = useState<ResizeMode>('contain');

  const [lastCapture, setLastCapture] = useState<CapturedItem | null>(null);
  const [isCapturingPhoto, setIsCapturingPhoto] = useState<boolean>(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBanner = useCallback((message: string) => {
    setBannerMessage(message);
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => {
      setBannerMessage(null);
    }, 3200);
  }, []);

  const checkAndRequestCameraPermission = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    try {
      const alreadyGranted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.CAMERA
      );
      if (alreadyGranted) {
        setHasCameraPermission(true);
        return true;
      }

      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: 'Camera Permission Required',
          message:
            'Android requires Camera permission to communicate with external USB UVC endoscopes and webcams.',
          buttonPositive: 'Allow',
          buttonNegative: 'Cancel',
        }
      );
      const granted = result === PermissionsAndroid.RESULTS.GRANTED;
      setHasCameraPermission(granted);
      return granted;
    } catch {
      return false;
    }
  }, []);

  const refreshAndConnect = useCallback(
    async (deviceId?: number | null) => {
      if (!UvcCamera.isAvailable()) return;
      const list = await UvcCamera.getConnectedDevices();
      setDevices(list);

      const granted = await checkAndRequestCameraPermission();
      if (!granted) {
        showBanner('Grant Camera permission to access USB video devices');
        return;
      }

      await UvcCamera.connect(deviceId ?? null);
    },
    [checkAndRequestCameraPermission, showBanner]
  );

  useEffect(() => {
    if (!UvcCamera.isAvailable()) return;

    const stateSub = UvcCamera.addListener('onCameraStateChange', (nextState) => {
      setCameraState(nextState);
      if (!nextState.isRecording) {
        setRecordingMs(0);
      }
    });

    const devicesSub = UvcCamera.addListener('onDeviceListChange', ({ devices: next }) => {
      setDevices(next);
    });

    const recSub = UvcCamera.addListener('onRecordingProgress', ({ durationMs }) => {
      setRecordingMs(durationMs);
    });

    const errSub = UvcCamera.addListener('onError', ({ message }) => {
      showBanner(message);
    });

    (async () => {
      const supported = await UvcCamera.isUsbHostSupported();
      setUsbHostSupported(supported);

      const initialState = await UvcCamera.getState();
      if (initialState) setCameraState(initialState);

      const granted = await checkAndRequestCameraPermission();
      const list = await UvcCamera.getConnectedDevices();
      setDevices(list);

      if (granted && list.length > 0 && !initialState?.isConnected) {
        await UvcCamera.connect(null);
      }
    })();

    const appStateSub = AppState.addEventListener('change', async (nextAppState) => {
      if (nextAppState === 'active' && Platform.OS === 'android') {
        const granted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.CAMERA
        );
        setHasCameraPermission(granted);
        const list = await UvcCamera.getConnectedDevices();
        setDevices(list);
      }
    });

    return () => {
      stateSub.remove();
      devicesSub.remove();
      recSub.remove();
      errSub.remove();
      appStateSub.remove();
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, [checkAndRequestCameraPermission, showBanner]);

  const disconnect = useCallback(async () => {
    await UvcCamera.disconnect();
  }, []);

  const rotateNext = useCallback(() => {
    setRotation((prev) => (((prev + 90) % 360) as RotationDegrees));
  }, []);

  const toggleMirrorHorizontal = useCallback(() => {
    setMirrorHorizontal((prev) => !prev);
  }, []);

  const toggleMirrorVertical = useCallback(() => {
    setMirrorVertical((prev) => !prev);
  }, []);

  const toggleResizeMode = useCallback(() => {
    setResizeMode((prev) => (prev === 'contain' ? 'cover' : 'contain'));
  }, []);

  const selectResolution = useCallback(
    async (option: ResolutionOption) => {
      try {
        const next = await UvcCamera.setResolution(
          option.width,
          option.height,
          option.frameFormat
        );
        if (next) setCameraState(next);
        showBanner(`Switched to ${option.width}×${option.height} ${option.formatLabel}`);
      } catch (err) {
        showBanner(err instanceof Error ? err.message : 'Failed to change resolution');
      }
    },
    [showBanner]
  );

  const updateControl = useCallback(
    async (key: string, value: number) => {
      try {
        const next = await UvcCamera.setControl(key, value);
        if (next) setCameraState(next);
      } catch (err) {
        showBanner(err instanceof Error ? err.message : 'Control update failed');
      }
    },
    [showBanner]
  );

  const toggleAutoFocus = useCallback(
    async (enabled: boolean) => {
      try {
        await UvcCamera.setAutoFocus(enabled);
        const refreshed = await UvcCamera.getState();
        if (refreshed) setCameraState(refreshed);
      } catch (err) {
        showBanner(err instanceof Error ? err.message : 'Auto-focus update failed');
      }
    },
    [showBanner]
  );

  const resetControls = useCallback(async () => {
    try {
      const next = await UvcCamera.resetControls();
      if (next) setCameraState(next);
      showBanner('Camera controls reset to defaults');
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to reset controls');
    }
  }, [showBanner]);

  const takePhoto = useCallback(async () => {
    if (!cameraState.isConnected || isCapturingPhoto) return;
    setIsCapturingPhoto(true);
    try {
      const result = await UvcCamera.takePhoto();
      setLastCapture({
        kind: 'photo',
        uri: result.uri,
        fileName: result.fileName,
        width: result.width,
        height: result.height,
      });
      showBanner(`Saved ${result.fileName}`);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Photo capture failed');
    } finally {
      setIsCapturingPhoto(false);
    }
  }, [cameraState.isConnected, isCapturingPhoto, showBanner]);

  const toggleRecording = useCallback(async () => {
    if (!cameraState.isConnected) return;
    try {
      if (cameraState.isRecording) {
        const result = await UvcCamera.stopRecording();
        if (result) {
          setLastCapture({
            kind: 'video',
            uri: result.uri,
            fileName: result.fileName,
            width: result.width,
            height: result.height,
            durationMs: result.durationMs,
          });
          showBanner(`Saved ${result.fileName}`);
        }
      } else {
        setRecordingMs(0);
        const started = await UvcCamera.startRecording();
        if (!started) {
          showBanner('Could not start video recording');
        }
      }
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Video recording error');
    }
  }, [cameraState.isConnected, cameraState.isRecording, showBanner]);

  return {
    cameraState,
    devices,
    hasCameraPermission,
    usbHostSupported,
    recordingMs,
    rotation,
    mirrorHorizontal,
    mirrorVertical,
    resizeMode,
    lastCapture,
    isCapturingPhoto,
    bannerMessage,
    checkAndRequestCameraPermission,
    refreshAndConnect,
    disconnect,
    rotateNext,
    toggleMirrorHorizontal,
    toggleMirrorVertical,
    toggleResizeMode,
    selectResolution,
    updateControl,
    toggleAutoFocus,
    resetControls,
    takePhoto,
    toggleRecording,
  };
}
