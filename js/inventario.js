/**
 * Controlador del Módulo de Inventario
 * =====================================
 * Maneja la gestión de productos del inventario
 */

class Inventario {
    constructor() {
        this.productos = [];
        this.initialized = false;
    }

    /**
     * Inicializa el sistema de inventario
     */
    async init() {
        if (this.initialized) return;

        // Inicializar base de datos
        await database.init();
        this.updateConnectionStatus();

        // Cargar productos
        await this.cargarProductos();

        // Configurar listeners de eventos
        this.setupEventListeners();

        // Suscribirse a cambios en tiempo real
        database.onDataChange(this.onDatabaseChange.bind(this));

        this.initialized = true;
        console.log('✅ Sistema de Inventario inicializado');
    }

    // ==========================================
    // GESTIÓN DE PRODUCTOS
    // ==========================================

    /**
     * Carga todos los productos del inventario
     */
    async cargarProductos() {
        try {
            this.productos = await database.getProductos();
            this.renderTablaProductos();
        } catch (error) {
            console.error('Error al cargar productos:', error);
            this.showNotification('Error al cargar productos', 'error');
        }
    }

    /**
     * Renderiza la tabla de productos
     */
    renderTablaProductos() {
        const tbody = document.getElementById('tabla-productos');

        if (this.productos.length === 0) {
            tbody.innerHTML = `
        <tr>
          <td colspan="5" style="text-align: center; padding: var(--space-8); color: var(--color-text-muted);">
            <p style="font-size: var(--text-3xl); margin-bottom: var(--space-2);">📦</p>
            <p>No hay productos en el inventario</p>
            <p style="font-size: var(--text-sm); margin-top: var(--space-2);">
              Agrega tu primer producto usando el formulario arriba
            </p>
          </td>
        </tr>
      `;
            return;
        }

        tbody.innerHTML = this.productos.map(producto => {
            const stockClass = producto.stock <= 5 ? 'stock-low' :
                producto.stock <= 20 ? 'stock-medium' :
                    'stock-high';

            // Usar imagen del producto o placeholder
            const imageUrl = producto.image_url || ProductImageService.getPlaceholder(producto.nombre.substring(0, 10));

            return `
        <tr>
          <td>
            <img src="${imageUrl}" 
                 alt="${producto.nombre}" 
                 style="width: 60px; height: 60px; object-fit: cover; border-radius: var(--radius-md); border: 1px solid var(--color-border);"
                 onerror="this.src='https://via.placeholder.com/60x60/8b5cf6/ffffff?text=?'"
            />
          </td>
          <td><code>${producto.codigo_barras}</code></td>
          <td><strong>${producto.nombre}</strong></td>
          <td>${this.formatCurrency(producto.precio)}</td>
          <td class="${stockClass}">${producto.stock} uds</td>
          <td>
            <div style="display: flex; gap: var(--space-2); align-items: center; justify-content: center;">
              <button class="btn-icon btn-stock-minus" data-id="${producto.id}" title="Quitar 1 unidad">
                ➖
              </button>
              <button class="btn-icon btn-stock-plus" data-id="${producto.id}" title="Agregar 1 unidad">
                ➕
              </button>
              <button class="btn-icon btn-delete" data-id="${producto.id}" data-nombre="${producto.nombre}" title="Eliminar producto">
                🗑️
              </button>
            </div>
          </td>
        </tr>
      `;
        }).join('');

        // Agregar event listeners a los botones
        this.attachActionListeners();
    }

    /**
     * Filtra productos por nombre o código de barras
     */
    filtrarProductos(query) {
        const tbody = document.getElementById('tabla-productos');
        const searchTerm = query.toLowerCase().trim();

        // Si no hay búsqueda, mostrar todos los productos
        if (!searchTerm) {
            this.renderTablaProductos();
            return;
        }

        // Filtrar productos
        const productosFiltrados = this.productos.filter(producto => {
            const nombre = producto.nombre.toLowerCase();
            const codigo = producto.codigo_barras.toLowerCase();
            return nombre.includes(searchTerm) || codigo.includes(searchTerm);
        });

        // Renderizar productos filtrados
        if (productosFiltrados.length === 0) {
            tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; padding: var(--space-8); color: var(--color-text-muted);">
            <p style="font-size: var(--text-3xl); margin-bottom: var(--space-2);">🔍</p>
            <p>No se encontraron productos</p>
            <p style="font-size: var(--text-sm); margin-top: var(--space-2);">
              Intenta con otro término de búsqueda
            </p>
          </td>
        </tr>
      `;
            return;
        }

        tbody.innerHTML = productosFiltrados.map(producto => {
            const stockClass = producto.stock <= 5 ? 'stock-low' :
                producto.stock <= 20 ? 'stock-medium' :
                    'stock-high';

            const imageUrl = producto.image_url || ProductImageService.getPlaceholder(producto.nombre.substring(0, 10));

            return `
        <tr>
          <td>
            <img src="${imageUrl}" 
                 alt="${producto.nombre}" 
                 style="width: 60px; height: 60px; object-fit: cover; border-radius: var(--radius-md); border: 1px solid var(--color-border);"
                 onerror="this.src='https://via.placeholder.com/60x60/8b5cf6/ffffff?text=?'"
            />
          </td>
          <td><code>${producto.codigo_barras}</code></td>
          <td><strong>${producto.nombre}</strong></td>
          <td>${this.formatCurrency(producto.precio)}</td>
          <td class="${stockClass}">${producto.stock} uds</td>
          <td>
            <div style="display: flex; gap: var(--space-2); align-items: center; justify-content: center;">
              <button class="btn-icon btn-stock-minus" data-id="${producto.id}" title="Quitar 1 unidad">
                ➖
              </button>
              <button class="btn-icon btn-stock-plus" data-id="${producto.id}" title="Agregar 1 unidad">
                ➕
              </button>
              <button class="btn-icon btn-delete" data-id="${producto.id}" data-nombre="${producto.nombre}" title="Eliminar producto">
                🗑️
              </button>
            </div>
          </td>
        </tr>
      `;
        }).join('');

        // Agregar event listeners a los botones
        this.attachActionListeners();
    }

    /**
     * Agrega un nuevo producto al inventario
     */
    async agregarProducto(event) {
        event.preventDefault();

        const nombre = document.getElementById('input-nombre').value.trim();
        const codigo = document.getElementById('input-codigo').value.trim();
        const precio = parseFloat(document.getElementById('input-precio').value);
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

        // Verificar si el código ya existe
        const existente = this.productos.find(p => p.codigo_barras === codigo);
        if (existente) {
            this.showNotification('Ya existe un producto con ese código de barras', 'warning');
            return;
        }

        try {
            // Mostrar mensaje de carga
            this.showNotification('🔍 Buscando imagen del producto...', 'info');

            // Obtener imagen automáticamente del código de barras
            const imageInfo = await ProductImageService.getProductInfo(codigo);

            // Si se encontró un nombre sugerido y el campo está vacío, usarlo
            let nombreFinal = nombre;
            if (imageInfo.suggestedName && !nombre) {
                nombreFinal = imageInfo.suggestedName;
            }

            const nuevoProducto = await database.addProducto({
                nombre: nombreFinal,
                codigo_barras: codigo,
                precio,
                stock,
                image_url: imageInfo.imageUrl
            });

            this.productos.push(nuevoProducto);
            this.renderTablaProductos();

            // Limpiar formulario
            document.getElementById('form-producto').reset();

            const sourceMsg = imageInfo.source !== 'default'
                ? ` (imagen de ${imageInfo.source})`
                : ' (imagen por defecto)';

            this.showNotification(`✅ Producto "${nombreFinal}" agregado exitosamente${sourceMsg}`, 'success');
        } catch (error) {
            console.error('Error al agregar producto:', error);
            this.showNotification('Error al agregar producto. Intenta nuevamente.', 'error');
        }
    }

    // ==========================================
    // EVENTOS Y UTILIDADES
    // ==========================================

    /**
     * Configura los event listeners
     */
    setupEventListeners() {
        // Formulario de producto
        document.getElementById('form-producto').addEventListener('submit',
            this.agregarProducto.bind(this));

        // Búsqueda en inventario
        const buscarInput = document.getElementById('buscar-inventario');
        if (buscarInput) {
            buscarInput.addEventListener('input', (e) => {
                this.filtrarProductos(e.target.value);
            });
        }
    }

    /**
     * Adjunta event listeners a los botones de acción
     */
    attachActionListeners() {
        // Botones de eliminar producto
        document.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.dataset.id;
                const nombre = e.target.dataset.nombre;
                this.eliminarProducto(id, nombre);
            });
        });

        // Botones de agregar stock
        document.querySelectorAll('.btn-stock-plus').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.dataset.id;
                this.ajustarStock(id, 1);
            });
        });

        // Botones de quitar stock
        document.querySelectorAll('.btn-stock-minus').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.dataset.id;
                this.ajustarStock(id, -1);
            });
        });
    }

    /**
     * Elimina un producto del inventario (con confirmación)
     */
    async eliminarProducto(id, nombre) {
        // Mostrar popup de confirmación
        const confirmar = confirm(`⚠️ ¿Estás seguro de eliminar el producto?\n\n"${nombre}"\n\nEsta acción no se puede deshacer.`);

        if (!confirmar) {
            return;
        }

        try {
            await database.deleteProducto(id);

            // Actualizar lista local
            this.productos = this.productos.filter(p => p.id !== id);
            this.renderTablaProductos();

            this.showNotification(`✅ Producto "${nombre}" eliminado exitosamente`, 'success');
        } catch (error) {
            console.error('Error al eliminar producto:', error);
            this.showNotification('Error al eliminar producto. Intenta nuevamente.', 'error');
        }
    }

    /**
     * Ajusta el stock de un producto (+1 o -1)
     */
    async ajustarStock(id, cambio) {
        const producto = this.productos.find(p => p.id === id);

        if (!producto) {
            this.showNotification('Producto no encontrado', 'error');
            return;
        }

        const nuevoStock = producto.stock + cambio;

        // No permitir stock negativo
        if (nuevoStock < 0) {
            this.showNotification('⚠️ El stock no puede ser negativo', 'warning');
            return;
        }

        try {
            await database.updateProducto(id, { stock: nuevoStock });

            // Actualizar lista local
            producto.stock = nuevoStock;
            this.renderTablaProductos();

            const accion = cambio > 0 ? 'agregada' : 'removida';
            this.showNotification(`Stock actualizado: ${producto.nombre} (${nuevoStock} uds)`, 'success');
        } catch (error) {
            console.error('Error al ajustar stock:', error);
            this.showNotification('Error al actualizar stock. Intenta nuevamente.', 'error');
        }
    }

    /**
     * Maneja cambios en la base de datos en tiempo real
     */
    async onDatabaseChange(change) {
        console.log('🔄 Cambio en base de datos:', change);
        await this.cargarProductos();
    }

    /**
     * Actualiza el estado de conexión en la UI
     */
    updateConnectionStatus() {
        const statusElement = document.getElementById('connection-status');
        const statusText = document.getElementById('status-text');
        const isOnline = database.isOnline;

        if (isOnline) {
            statusElement.classList.remove('offline');
            statusElement.classList.add('online');
            statusText.textContent = 'En línea';
            statusElement.querySelector('.status-dot').classList.remove('offline');
            statusElement.querySelector('.status-dot').classList.add('online');
        } else {
            statusElement.classList.remove('online');
            statusElement.classList.add('offline');
            statusText.textContent = 'Modo Offline';
            statusElement.querySelector('.status-dot').classList.remove('online');
            statusElement.querySelector('.status-dot').classList.add('offline');
        }
    }

    /**
     * Muestra una notificación
     */
    showNotification(message, type = 'success') {
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;
        document.body.appendChild(notification);

        setTimeout(() => {
            notification.remove();
        }, CONFIG.UI.NOTIFICATION_DURATION);
    }

    /**
     * Formatea un número como moneda
     */
    formatCurrency(amount) {
        return new Intl.NumberFormat(CONFIG.UI.CURRENCY_LOCALE, {
            style: 'currency',
            currency: CONFIG.UI.CURRENCY
        }).format(amount);
    }
}

// ==========================================
// INICIALIZACIÓN
// ==========================================
const inventario = new Inventario();

// Inicializar cuando el DOM esté listo
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => inventario.init());
} else {
    inventario.init();
}

// Exportar para uso global
window.inventario = inventario;
