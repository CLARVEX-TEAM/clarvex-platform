-- Una meta anticipada y una captura en cero son indistinguibles en el histórico.
ALTER TABLE "Kpi" ADD COLUMN "salesCapturedAt" TIMESTAMP(3);
