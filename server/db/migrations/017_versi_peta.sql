-- Nomor versi dibaca sekali per permintaan analisis. Hanya perubahan yang
-- sudah commit terlihat, termasuk bila seed dijalankan dari proses lain.
CREATE TABLE versi_peta (
  tunggal boolean PRIMARY KEY DEFAULT true CHECK (tunggal),
  revisi bigint NOT NULL DEFAULT 0,
  raster bigint NOT NULL DEFAULT 0
);
INSERT INTO versi_peta DEFAULT VALUES;

CREATE FUNCTION ubah_versi_peta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE versi_peta SET revisi = revisi + 1,
    raster = raster + CASE WHEN TG_TABLE_NAME = 'bahaya_raster' THEN 1 ELSE 0 END;
  RETURN NULL;
END;
$$;

CREATE TRIGGER versi_raster AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON bahaya_raster
  FOR EACH STATEMENT EXECUTE FUNCTION ubah_versi_peta();
CREATE TRIGGER versi_zona AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON wilayah_bahaya
  FOR EACH STATEMENT EXECUTE FUNCTION ubah_versi_peta();
CREATE TRIGGER versi_pantau AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON titik_pantau
  FOR EACH STATEMENT EXECUTE FUNCTION ubah_versi_peta();
CREATE TRIGGER versi_wilayah AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON wilayah
  FOR EACH STATEMENT EXECUTE FUNCTION ubah_versi_peta();
