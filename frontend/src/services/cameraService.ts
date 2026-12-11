import type { CameraDeviceInfo } from "@/types/veylance";

export interface CameraStreamHandle {
  stream: MediaStream;
  deviceId: string;
  label: string;
}

class CameraService {
  /**
   * Lists available video input devices. Device labels are only populated
   * by the browser once camera permission has been granted.
   */
  async listVideoDevices(): Promise<CameraDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === "videoinput")
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Camera Input ${idx + 1}`,
      }));
  }

  async startWebcam(deviceId?: string): Promise<CameraStreamHandle> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "MediaDevices API unavailable. Ensure you are running on localhost or HTTPS."
      );
    }

    const constraints: MediaStreamConstraints = {
      video: deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings();

    return {
      stream,
      deviceId: settings?.deviceId || deviceId || "default",
      label: track?.label || "Primary Webcam",
    };
  }

  stopStream(stream: MediaStream | null): void {
    if (!stream) return;
    stream.getTracks().forEach((track) => track.stop());
  }

  captureFrameAsCanvas(videoEl: HTMLVideoElement, canvasEl: HTMLCanvasElement): boolean {
    if (videoEl.readyState < 2 || videoEl.videoWidth === 0) return false;
    canvasEl.width = videoEl.videoWidth;
    canvasEl.height = videoEl.videoHeight;
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
    return true;
  }
}

export const cameraService = new CameraService();

