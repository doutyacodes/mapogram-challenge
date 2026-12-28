"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, Printer, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { Modal, api, primaryButton, secondaryButton } from "./ui";

/** Shows the QR code to print and place at the challenge's location. */
export default function QrModal({ challenge, onClose }) {
  const [image, setImage] = useState(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const show = async (method) => {
    setError("");
    setConfirming(false);
    try {
      const [{ text }, QRCode] = await Promise.all([api(`challenges/${challenge.id}/qr`, { method }), import("qrcode")]);
      setImage(await QRCode.toDataURL(text, { width: 800, margin: 3, errorCorrectionLevel: "M" }));
      if (method === "POST") toast.success("New QR code made. Print it and replace the old one.");
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    show("GET");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge.id]);

  // Print only the code and the challenge's name
  const print = () => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.body.style.cssText = "font-family:sans-serif;text-align:center;padding:24px";
    const line = (tag, text) => {
      const el = doc.createElement(tag);
      el.textContent = text;
      doc.body.append(el);
    };
    const img = doc.createElement("img");
    img.style.width = "12cm";
    img.onload = () => {
      frame.contentWindow.addEventListener("afterprint", () => frame.remove());
      frame.contentWindow.print();
    };
    img.src = image;
    doc.body.append(img);
    line("h1", challenge.title);
    line("p", "Open this challenge in Mapogram and scan the code to complete it.");
  };

  return (
    <Modal title="QR code" onClose={onClose}>
      <div className="space-y-4 overflow-y-auto p-5 text-center">
        <div>
          <p className="font-medium">{challenge.title}</p>
          <p className="text-sm text-slate-600">
            {challenge.district_name}, {challenge.page_name}
          </p>
        </div>
        <div className="mx-auto flex aspect-square w-64 items-center justify-center rounded-lg border border-slate-200">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt={`QR code for ${challenge.title}`} className="h-full w-full" />
          ) : error ? null : (
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          )}
        </div>
        <p role="alert" className="text-sm text-red-600 empty:hidden">
          {error}
        </p>
        <p className="text-sm text-slate-600">
          Print this and place it at the location. Anyone with a copy can complete the challenge, so don&apos;t post it online.
        </p>
        {image && (
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={print} className={primaryButton}>
              <Printer className="h-4 w-4" /> Print
            </button>
            <a href={image} download={`challenge-${challenge.id}-qr.png`} className={secondaryButton}>
              <Download className="h-4 w-4" /> Download
            </a>
            <button type="button" onClick={() => setConfirming(true)} className={secondaryButton}>
              <RefreshCw className="h-4 w-4" /> New code
            </button>
          </div>
        )}
        {confirming && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
            <p>Printed copies of the current code will stop working.</p>
            <div className="mt-2 flex justify-center gap-2">
              <button type="button" onClick={() => show("POST")} className={primaryButton}>
                Make a new code
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>
                Keep it
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
