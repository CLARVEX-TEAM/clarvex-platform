"use client";

import type React from "react";
import { motion } from "framer-motion";
import { Camera, Fingerprint } from "lucide-react";
import type { User } from "@/lib/types";
import { Badge, Button, ProfileAvatar } from "@/components/ui";

export function ProfileStep({
  user,
  photoPreview,
  biometricStatus,
  error,
  busy,
  fileInputRef,
  onPhotoChange,
  onBiometricSetup,
  onContinue
}: {
  user: User | null;
  photoPreview: string | null;
  biometricStatus: "idle" | "active" | "done";
  error: string;
  busy: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onPhotoChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBiometricSetup: () => void;
  onContinue: () => void;
}) {
  return (
    <motion.div
      key="profile-setup"
      initial={{ opacity: 0, x: 48 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -48 }}
      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="w-full">
        <div className="mb-5 flex items-center gap-4">
          <ProfileAvatar name={user?.name ?? "CL"} photoUrl={photoPreview ?? user?.photoUrl} size="lg" />
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-ink">
              {user?.name}
            </h2>
            <p className="mt-1 text-sm text-muted">
              Personaliza tu perfil
            </p>
          </div>
        </div>

        <div className="grid gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="border border-line bg-panel flex min-h-14 items-center justify-between rounded-2xl px-4 text-left"
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Camera className="text-volt" size={18} />
              Agregar foto de perfil
            </span>
            {photoPreview ? <Badge tone="done">guardada</Badge> : <Badge tone="info">opcional</Badge>}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={onPhotoChange}
          />

          {biometricStatus === "done" ? (
            <div className="border border-line bg-panel flex min-h-14 items-center justify-between rounded-2xl px-4">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Fingerprint className="text-volt" size={18} />
                Biometría activada
              </span>
              <Badge tone="done">activa</Badge>
            </div>
          ) : (
            <button
              type="button"
              onClick={onBiometricSetup}
              disabled={busy}
              className="border border-line bg-panel flex min-h-14 items-center justify-between rounded-2xl px-4 text-left"
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Fingerprint className="text-volt" size={18} />
                {biometricStatus === "active" ? "Activando..." : "Activar Face ID / Huella"}
              </span>
              <Badge tone={biometricStatus === "active" ? "info" : undefined}>
                {biometricStatus === "active" ? "espera" : "opcional"}
              </Badge>
            </button>
          )}
        </div>

        {error ? <p role="alert" className="mt-3 text-sm font-semibold">{error}</p> : null}
        <Button
          className="mt-5 w-full rounded-2xl"
          variant="primary"
          onClick={onContinue}
        >
          Continuar
        </Button>
      </div>
    </motion.div>
  );
}
