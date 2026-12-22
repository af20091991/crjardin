-- Assistant AP : quantité structurée (valeur + unité) déduite automatiquement du texte libre.
-- Le texte d'origine (quantity) reste la source ; un trigger recalcule la valeur et l'unité à chaque
-- insertion ou modification. Idempotent.

ALTER TABLE public.ap_supplies
  ADD COLUMN IF NOT EXISTS quantity_value numeric,
  ADD COLUMN IF NOT EXISTS quantity_unit text;

CREATE OR REPLACE FUNCTION public.ap_parse_quantity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  m text[];
BEGIN
  NEW.quantity_value := NULL;
  NEW.quantity_unit := NULL;
  IF NEW.quantity IS NULL OR btrim(NEW.quantity) = '' THEN
    RETURN NEW;
  END IF;
  -- « 3 pièce », « 255,5 godets », « x10 », « 9,6 m³ » : nombre (virgule ou point) puis unité facultative.
  m := regexp_match(NEW.quantity, '^\s*x?\s*(\d+(?:[.,]\d+)?)\s*(.*)$', 'i');
  IF m IS NULL THEN
    RETURN NEW;
  END IF;
  NEW.quantity_value := replace(m[1], ',', '.')::numeric;
  IF length(btrim(m[2])) BETWEEN 1 AND 30 THEN
    NEW.quantity_unit := btrim(m[2]);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ap_supplies_parse_quantity ON public.ap_supplies;
CREATE TRIGGER ap_supplies_parse_quantity
  BEFORE INSERT OR UPDATE OF quantity ON public.ap_supplies
  FOR EACH ROW EXECUTE FUNCTION public.ap_parse_quantity();

-- Rétro-remplissage des lignes existantes.
UPDATE public.ap_supplies SET quantity = quantity;
