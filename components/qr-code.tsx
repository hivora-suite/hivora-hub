"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode-generator";

interface QRCodeProps {
  data: string;
  size?: number;
  className?: string;
}

export function QRCodeComponent({ data, size = 256, className }: QRCodeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const qr = QRCode(0, "M");
    qr.addData(data);
    qr.make();

    const moduleCount = qr.getModuleCount();
    const tileSize = size / moduleCount;

    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);

    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount; col++) {
        if (qr.isDark(row, col)) {
          ctx.fillStyle = "#000";
          ctx.fillRect(col * tileSize, row * tileSize, tileSize, tileSize);
        }
      }
    }
  }, [data, size]);

  return <canvas ref={canvasRef} width={size} height={size} className={className} />;
}
