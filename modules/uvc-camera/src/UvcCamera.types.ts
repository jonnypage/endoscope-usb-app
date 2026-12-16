import type { ViewProps } from 'react-native';

export type ConnectionState =
  | 'disconnected'
  | 'requesting_permission'
  | 'connecting'
  | 'connected'
  | 'error';

export type ResizeMode = 'contain' | 'cover';

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface UsbDeviceInfo {
  deviceId: number;
  deviceName: string;
  productName: string;
  manufacturerName?: string | null;
  vendorId: number;
  productId: number;
  hasPermission: boolean;
  isConnected: boolean;
}

export interface ResolutionOption {
  width: number;
  height: number;
  frameFormat: number;
  formatLabel: string;
  fps: number;
}

export interface CameraControl {
  key: string;
  label: string;
  supported: boolean;
  value: number;
}

export interface UvcCameraState {
  connectionState: ConnectionState;
  statusMessage?: string | null;
  isConnected: boolean;
  isRecording: boolean;
  deviceName?: string | null;
  productName?: string | null;
  deviceId?: number | null;
  width: number;
  height: number;
  frameFormat: number;
  supportedResolutions: ResolutionOption[];
  controls: CameraControl[];
  autoFocusSupported: boolean;
  autoFocusEnabled: boolean;
}

export interface PhotoCaptureResult {
  uri: string;
  fileName: string;
  width: number;
  height: number;
}

export interface VideoRecordResult {
  uri: string;
  fileName: string;
  width: number;
  height: number;
  durationMs: number;
}

export type UvcCameraEvents = {
  onCameraStateChange: (state: UvcCameraState) => void;
  onDeviceListChange: (payload: { devices: UsbDeviceInfo[] }) => void;
  onRecordingProgress: (payload: { durationMs: number }) => void;
  onError: (payload: { code: string; message: string }) => void;
};

export interface UvcCameraViewProps extends ViewProps {
  autoConnect?: boolean;
  rotation?: RotationDegrees;
  mirrorHorizontal?: boolean;
  mirrorVertical?: boolean;
  resizeMode?: ResizeMode;
}
