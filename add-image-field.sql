-- ==========================================
-- AGREGAR CAMPOS ADICIONALES A PRODUCTOS
-- ==========================================
-- Ejecuta este script en Supabase SQL Editor

-- 1. Agregar columna image_url si no existe
ALTER TABLE productos 
ADD COLUMN IF NOT EXISTS image_url TEXT;

-- 2. Agregar columna costo_proveedor para calcular ganancias
ALTER TABLE productos 
ADD COLUMN IF NOT EXISTS costo_proveedor NUMERIC(10, 2) DEFAULT 0 CHECK (costo_proveedor >= 0);

-- Comentarios para documentación
COMMENT ON COLUMN productos.image_url IS 'URL de la imagen del producto (obtenida automáticamente o manual)';
COMMENT ON COLUMN productos.costo_proveedor IS 'Costo de compra al proveedor (para calcular ganancias)';

-- Verificar que se agregaron correctamente
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'productos'
ORDER BY ordinal_position;
