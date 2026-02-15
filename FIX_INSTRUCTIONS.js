/**
 * INSTRUCCIONES PARA ARREGLAR EL ERROR Y AGREGAR COSTO DE PROVEEDOR
 * ==================================================================
 * 
 * PASO 1: Ejecutar el SQL en Supabase
 * ------------------------------------
 * Ve a Supabase SQL Editor y ejecuta el archivo: add-image-field.sql
 * 
 * PASO 2: Actualizar database.js
 * -------------------------------
 * En el archivo js/database.js, línea 97-104, reemplaza:
 */

// ANTES (líneas 97-104):
async addProducto(producto) {
    const nuevoProducto = {
        codigo_barras: producto.codigo_barras,
        nombre: producto.nombre,
        precio: parseFloat(producto.precio),
        stock: parseInt(producto.stock),
        created_at: new Date().toISOString()
    };

// DESPUÉS (reemplazar con esto):
async addProducto(producto) {
        const nuevoProducto = {
            codigo_barras: producto.codigo_barras,
            nombre: producto.nombre,
            precio: parseFloat(producto.precio),
            stock: parseInt(producto.stock),
            image_url: producto.image_url || null,
            costo_proveedor: parseFloat(producto.costo_proveedor) || 0,
            created_at: new Date().toISOString()
        };

/**
 * PASO 3: Actualizar inventario.html
 * -----------------------------------
 * En el archivo inventario.html, después del campo "Precio" (línea 69),
 * agrega este nuevo campo ANTES del campo "Stock":
 */

// AGREGAR ESTE CÓDIGO después de la línea 69:
/*
                        <div class="form-group">
                            <label for="input-costo" class="label">Costo Proveedor (MXN)</label>
                            <input type="number" id="input-costo" class="input" placeholder="0.00" step="0.01" min="0">
                            <small style="color: var(--color-text-muted); font-size: var(--text-xs); margin-top: var(--space-1); display: block;">
                                Opcional - Para calcular ganancias
                            </small>
                        </div>
*/

/**
 * PASO 4: Actualizar inventario.js
 * ---------------------------------
 * En el archivo js/inventario.js, línea 119-164, actualizar la función agregarProducto:
 */

// REEMPLAZAR la función agregarProducto completa con esta versión:
async agregarProducto(event) {
            event.preventDefault();

            const nombre = document.getElementById('input-nombre').value.trim();
            const codigo = document.getElementById('input-codigo').value.trim();
            const precio = parseFloat(document.getElementById('input-precio').value);
            const costo = parseFloat(document.getElementById('input-costo').value) || 0;
            const stock = parseInt(document.getElementById('input-stock').value);

            // Validaciones
            if (!nombre || !codigo || isNaN(precio) || isNaN(stock)) {
                this.showNotification('Por favor completa todos los campos correctamente', 'warning');
                return;
            }

            if (precio < CONFIG.VALIDATION.MIN_PRICE || precio > CONFIG.VALIDATION.MAX_PRICE) {
                this.showNotification('El precio debe estar entre $0.01 y $999,999.99', 'warning');
                return;
            }

            // Validar que el precio de venta sea mayor al costo
            if (costo > 0 && precio <= costo) {
                const confirmar = confirm('⚠️ El precio de venta es menor o igual al costo del proveedor.\n¿Deseas continuar de todas formas?');
                if (!confirmar) return;
            }

            // Verificar si el código ya existe
            const existente = this.productos.find(p => p.codigo_barras === codigo);
            if (existente) {
                this.showNotification('Ya existe un producto con ese código de barras', 'warning');
                return;
            }

            try {
                // Mostrar mensaje de carga
                this.showNotification('🔍 Buscando imagen del producto...', 'info');
async addProducto(producto) {
                    const nuevoProducto = {
                        codigo_barras: producto.codigo_barras,
                        nombre: producto.nombre,
                        precio: parseFloat(producto.precio),
                        stock: parseInt(producto.stock),
                        image_url: producto.image_url || null,
                        costo_proveedor: parseFloat(producto.costo_proveedor) || 0,
                        created_at: new Date().toISOString()
                    };

                    imageUrl = null;
                }

                const nuevoProducto = await database.addProducto({
                    nombre: nombre,
                    codigo_barras: codigo,
                    precio: precio,
                    costo_proveedor: costo,
                    stock: stock,
                    image_url: imageUrl
                });

                this.productos.push(nuevoProducto);
                this.renderTablaProductos();

                // Limpiar formulario
                document.getElementById('form-producto').reset();

                // Calcular y mostrar ganancia
                const ganancia = precio - costo;
                const margen = costo > 0 ? ((ganancia / precio) * 100).toFixed(1) : 0;
                const profitMsg = costo > 0 ? ` (Ganancia: ${this.formatCurrency(ganancia)} - ${margen}%)` : '';

                this.showNotification(`✅ Producto "${nombre}" agregado exitosamente${profitMsg}`, 'success');
            } catch (error) {
                console.error('Error al agregar producto:', error);
                this.showNotification('Error al agregar producto: ' + error.message, 'error');
            }
        }

/**
 * RESUMEN DE CAMBIOS
 * ===================
 * 
 * ✅ Se agregó el campo image_url a la base de datos
 * ✅ Se agregó el campo costo_proveedor a la base de datos
 * ✅ Se actualizó database.js para guardar estos campos
 * ✅ Se agregó el campo "Costo Proveedor" al formulario
 * ✅ Se actualizó inventario.js para:
 *    - Capturar el costo del proveedor
 *    - Validar que el precio sea mayor al costo
 *    - Calcular y mostrar la ganancia al agregar productos
 *    - Manejar errores de imagen correctamente
 * 
 * BENEFICIOS:
 * -----------
 * - Imágenes automáticas de productos
 * - Cálculo de ganancias por producto
 * - Margen de ganancia en porcentaje
 * - Validación de precios vs costos
 */
