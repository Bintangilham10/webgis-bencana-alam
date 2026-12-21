-- Sebuah Update atau Cancel dapat datang lebih dulu daripada peringatan
-- yang dirujuknya. Simpan rujukan secara mandiri, termasuk pesan yang tidak
-- membawa poligon atau masa berlaku untuk digambar di peta.
CREATE TABLE cap_revisions (
  identifier    text PRIMARY KEY,
  url           text NOT NULL UNIQUE,
  msg_type      text NOT NULL CHECK (msg_type IN ('Update', 'Cancel')),
  sent          timestamptz NOT NULL,
  replaces      text[] NOT NULL CHECK (cardinality(replaces) > 0),
  first_seen_at timestamptz NOT NULL DEFAULT now()
);
