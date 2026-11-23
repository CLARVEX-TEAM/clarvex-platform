CREATE TABLE "PosCorte" (
  "id" TEXT PRIMARY KEY, "storeId" TEXT NOT NULL REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "date" DATE NOT NULL, "revision" INTEGER NOT NULL, "actor" TEXT NOT NULL,
  "conIva" DECIMAL(14,2) NOT NULL, "sinIva" DECIMAL(14,2) NOT NULL,
  "ajustes" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "PosCorte_storeId_date_revision_key" ON "PosCorte" ("storeId","date","revision");

CREATE TABLE "CambioTurno" (
  "id" BIGSERIAL PRIMARY KEY,
  "storeId" TEXT NOT NULL REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "date" DATE NOT NULL, "antes" JSONB NOT NULL, "despues" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CambioTurno_storeId_userId_date_createdAt_idx" ON "CambioTurno" ("storeId","userId","date","createdAt");

-- Captura tanto Retool como importaciones, dentro de la misma transacción del horario.
CREATE FUNCTION registrar_cambio_turno() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  anterior jsonb := '["SIN_CAPTURA",null,null]';
  siguiente jsonb := anterior;
  fila "Schedule"%ROWTYPE;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    anterior := jsonb_build_array(OLD.status, OLD."startTime", OLD."endTime");
    fila := OLD;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    siguiente := jsonb_build_array(NEW.status, NEW."startTime", NEW."endTime");
    fila := NEW;
  END IF;
  IF anterior = siguiente THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM "RetailAlertLog" l WHERE l."storeId" = fila."storeId" AND l."userId" = fila."userId"
      AND l."alertType" = 'WA_HORARIOS_SEMANA'
      AND l."periodKey" LIKE to_char(fila.date::date - extract(dow FROM fila.date)::int,'YYYY-MM-DD') || ':%'
  ) THEN RETURN NULL; END IF;
  INSERT INTO "CambioTurno" ("storeId","userId","date","antes","despues")
  VALUES (fila."storeId",fila."userId",fila.date,anterior,siguiente);
  RETURN NULL;
END $$;
CREATE TRIGGER cambio_de_turno AFTER INSERT OR UPDATE OR DELETE ON "Schedule"
FOR EACH ROW EXECUTE FUNCTION registrar_cambio_turno();
