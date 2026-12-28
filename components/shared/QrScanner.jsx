"use client";

import { useEffect, useRef } from "react";

const SCAN_EVERY_MS = 150;
const MAX_FRAME_WIDTH = 640; // enough to read a QR code, and fast on phones

const cameraMessage = (error) => {
  if (error?.name === "NotAllowedError") return "Allow camera access to scan the QR code.";
  if (error?.name === "NotFoundError") return "No camera found on this device.";
  return "Could not open the camera. Please try again.";
};

/**
 * Live camera view that reads one QR code. Mount it to start the camera, unmount it to stop.
 * Calls onScan(text) once, or onError(message) when the camera can't be used.
 */
export default function QrScanner({ onScan, onError, className = "" }) {
  const videoRef = useRef(null);
  const handlers = useRef({ onScan, onError });

  useEffect(() => {
    handlers.current = { onScan, onError };
  });

  useEffect(() => {
    let stopped = false;
    let stream = null;
    let timer = null;

    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera not supported");
        const [{ default: jsQR }, camera] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }),
        ]);
        stream = camera;
        if (stopped) return stop(); // closed while the permission question was open

        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });

        const readFrame = () => {
          if (stopped) return;
          if (video.videoWidth) {
            const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const frame = context.getImageData(0, 0, canvas.width, canvas.height);
            const found = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
            if (found?.data) {
              stop();
              handlers.current.onScan(found.data);
              return;
            }
          }
          timer = setTimeout(readFrame, SCAN_EVERY_MS);
        };
        readFrame();
      } catch (error) {
        if (stopped) return;
        stop();
        handlers.current.onError(cameraMessage(error));
      }
    };

    start();
    return stop;
  }, []);

  return <video ref={videoRef} className={className} muted playsInline aria-label="Camera view for scanning the QR code" />;
}
