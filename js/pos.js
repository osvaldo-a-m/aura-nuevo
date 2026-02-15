/**
 * Controlador del Módulo POS
 * ==========================
 * Maneja toda la lógica del punto de venta:
 * - Gestión del carrito
 * - Alta de productos
 * - Búsqueda y sugerencias
 * - Integración con scanner
 * - Procesamiento de ventas
 */

class POS {
    constructor() {
        this.carrito = [];
        this.productos = [];
        this.initialized = false;
    }

    /**
     * Inicializa el sistema POS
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

        // Inicializar scanner de c ódigos
        BarcodeScanner.init(this.onBarcodeScanned.bind(this));

        // Suscribirse a cambios en tiempo real
        database.onDataChange(this.onDatabaseChange.bind(this));

        this.initialized = true;
        console.log('✅ Sistema POS inicializado');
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

        // Si el elemento no existe en esta página, salir silenciosamente
        if (!tbody) {
            return;
        }

        if (this.productos.length === 0) {
            tbody.innerHTML = `
        <tr>
          <td colspan="4" style="text-align: center; padding: var(--space-8); color: var(--color-text-muted);">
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

            return `
        <tr>
          <td><code>${producto.codigo_barras}</code></td>
          <td><strong>${producto.nombre}</strong></td>
          <td>${this.formatCurrency(producto.precio)}</td>
          <td class="${stockClass}">${producto.stock} uds</td>
        </tr>
      `;
        }).join('');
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
            const nuevoProducto = await database.addProducto({
                nombre,
                codigo_barras: codigo,
                precio,
                stock
            });

            this.productos.push(nuevoProducto);
            this.renderTablaProductos();

            // Limpiar formulario
            document.getElementById('form-producto').reset();

            this.showNotification(`✅ Producto "${nombre}" agregado exitosamente`, 'success');
        } catch (error) {
            console.error('Error al agregar producto:', error);
            this.showNotification('Error al agregar producto. Intenta nuevamente.', 'error');
        }
    }

    // ==========================================
    // GESTIÓN DEL CARRITO
    // ==========================================

    /**
     * Agrega un producto al carrito
     */
    agregarAlCarrito(producto) {
        // Verificar stock disponible
        if (producto.stock <= 0) {
            this.showNotification(`⚠️ "${producto.nombre}" está agotado`, 'warning');
            return;
        }

        // Buscar si ya está en el carrito
        const itemExistente = this.carrito.find(item => item.producto.id === producto.id);

        if (itemExistente) {
            // Verificar que no excedamos el stock
            if (itemExistente.cantidad >= producto.stock) {
                this.showNotification(`⚠️ No hay más stock disponible de "${producto.nombre}"`, 'warning');
                return;
            }
            itemExistente.cantidad++;
        } else {
            this.carrito.push({
                producto: producto,
                cantidad: 1
            });
        }

        this.renderCarrito();
        this.showNotification(`➕ "${producto.nombre}" agregado al carrito`, 'success');

        // Animación flash en el carrito
        const cartElement = document.querySelector('.pos-cart');
        cartElement.classList.add('scanner-active');
        setTimeout(() => cartElement.classList.remove('scanner-active'), 1000);
    }

    /**
     * Elimina un producto del carrito
     */
    eliminarDelCarrito(index) {
        const item = this.carrito[index];
        this.carrito.splice(index, 1);
        this.renderCarrito();
        this.showNotification(`🗑️ "${item.producto.nombre}" eliminado del carrito`, 'success');
    }

    /**
     * Incrementa la cantidad de un producto en el carrito
     */
    incrementarCantidad(index) {
        const item = this.carrito[index];

        // Verificar que no excedamos el stock
        if (item.cantidad >= item.producto.stock) {
            this.showNotification(`⚠️ No hay más stock disponible de "${item.producto.nombre}"`, 'warning');
            return;
        }

        item.cantidad++;
        this.renderCarrito();
    }

    /**
     * Decrementa la cantidad de un producto en el carrito
     */
    decrementarCantidad(index) {
        const item = this.carrito[index];

        if (item.cantidad <= 1) {
            // Si solo hay 1, eliminar del carrito
            this.eliminarDelCarrito(index);
            return;
        }

        item.cantidad--;
        this.renderCarrito();
    }

    /**
     * Limpia todo el carrito
     */
    limpiarCarrito() {
        if (this.carrito.length === 0) return;

        if (confirm('¿Estás seguro de limpiar el carrito?')) {
            this.carrito = [];
            this.renderCarrito();
            this.showNotification('🗑️ Carrito limpiado', 'success');
        }
    }

    /**
     * Renderiza el carrito
     */
    renderCarrito() {
        const cartItems = document.getElementById('cart-items');
        const cartTotal = document.getElementById('cart-total');
        const btnFinalizar = document.getElementById('btn-finalizar-venta');
        const btnLimpiar = document.getElementById('btn-limpiar-carrito');

        if (this.carrito.length === 0) {
            cartItems.innerHTML = `
        <div class="cart-empty">
          <p style="font-size: var(--text-3xl); margin-bottom: var(--space-2);">🛍️</p>
          <p>No hay productos en el carrito</p>
          <p style="font-size: var(--text-xs); margin-top: var(--space-2);">
            Escanea o busca productos para agregar
          </p>
        </div>
      `;
            cartTotal.textContent = this.formatCurrency(0);
            btnFinalizar.disabled = true;
            btnLimpiar.disabled = true;
            return;
        }

        // Renderizar items con controles de cantidad
        cartItems.innerHTML = this.carrito.map((item, index) => {
            const subtotal = item.producto.precio * item.cantidad;
            const stockDisponible = item.producto.stock;
            const puedeIncrementar = item.cantidad < stockDisponible;

            return `
        <div class="cart-item" data-index="${index}">
          <div class="cart-item-info">
            <div class="cart-item-name">${item.producto.nombre}</div>
            <div class="cart-item-controls">
              <button class="btn-cart-control btn-decrement" data-index="${index}" ${item.cantidad <= 1 ? 'disabled' : ''}>
                ➖
              </button>
              <span class="cart-item-quantity">${item.cantidad}</span>
              <button class="btn-cart-control btn-increment" data-index="${index}" ${!puedeIncrementar ? 'disabled' : ''}>
                ➕
              </button>
              <span class="cart-item-price-unit">× ${this.formatCurrency(item.producto.precio)}</span>
            </div>
            <div class="cart-item-stock-info" style="font-size: var(--text-xs); color: var(--color-text-muted); margin-top: var(--space-1);">
              Stock: ${stockDisponible} uds
            </div>
          </div>
          <div class="cart-item-actions">
            <div class="cart-item-price">${this.formatCurrency(subtotal)}</div>
            <button class="btn-remove-item" data-index="${index}" title="Eliminar producto">
              🗑️
            </button>
          </div>
        </div>
      `;
        }).join('');

        // Calcular total
        const total = this.carrito.reduce((sum, item) => {
            return sum + (item.producto.precio * item.cantidad);
        }, 0);

        cartTotal.textContent = this.formatCurrency(total);
        btnFinalizar.disabled = false;
        btnLimpiar.disabled = false;

        // Event listeners para controles de cantidad
        document.querySelectorAll('.btn-increment').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.incrementarCantidad(index);
            });
        });

        document.querySelectorAll('.btn-decrement').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.decrementarCantidad(index);
            });
        });

        // Event listeners para eliminar items
        document.querySelectorAll('.btn-remove-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.eliminarDelCarrito(index);
            });
        });
    }

    /**
     * Finaliza la venta
     */
    async finalizarVenta() {
        if (this.carrito.length === 0) return;

        if (!confirm('¿Finalizar la venta?')) return;

        try {
            // Actualizar stock de cada producto
            for (const item of this.carrito) {
                const nuevoStock = item.producto.stock - item.cantidad;
                await database.updateStock(item.producto.id, nuevoStock);

                // Actualizar en la lista local
                const producto = this.productos.find(p => p.id === item.producto.id);
                if (producto) {
                    producto.stock = nuevoStock;
                }
            }

            // Calcular total
            const total = this.carrito.reduce((sum, item) => {
                return sum + (item.producto.precio * item.cantidad);
            }, 0);

            this.showNotification(
                `✅ Venta completada por ${this.formatCurrency(total)}`,
                'success'
            );

            // Limpiar carrito y actualizar vista
            this.carrito = [];
            this.renderCarrito();
            this.renderTablaProductos();

        } catch (error) {
            console.error('Error al finalizar venta:', error);
            this.showNotification('❌ Error al procesar la venta', 'error');
        }
    }

    // ==========================================
    // BÚSQUEDA Y SUGERENCIAS
    // ==========================================

    /**
     * Busca productos por nombre
     */
    buscarProductos(query) {
        if (!query || query.length < 2) {
            this.hideSuggestions();
            return;
        }

        const resultados = this.productos.filter(producto =>
            producto.nombre.toLowerCase().includes(query.toLowerCase()) ||
            producto.codigo_barras.includes(query)
        ).slice(0, 5); // Máximo 5 resultados

        this.showSuggestions(resultados);
    }

    /**
     * Muestra sugerencias de búsqueda
     */
    showSuggestions(productos) {
        const container = document.getElementById('producto-suggestions');

        if (productos.length === 0) {
            this.hideSuggestions();
            return;
        }

        container.innerHTML = productos.map(producto => `
      <div class="suggestion-item" data-producto-id="${producto.id}">
        <div>
          <div style="font-weight: 600;">${producto.nombre}</div>
          <div style="font-size: var(--text-xs); color: var(--color-text-muted);">
            ${producto.codigo_barras} • Stock: ${producto.stock}
          </div>
        </div>
        <div style="font-weight: 700; color: var(--color-primary-light);">
          ${this.formatCurrency(producto.precio)}
        </div>
      </div>
    `).join('');

        container.classList.remove('hidden');

        // Event listeners
        container.querySelectorAll('.suggestion-item').forEach(item => {
            item.addEventListener('click', () => {
                const productoId = item.dataset.productoId;
                const producto = this.productos.find(p => p.id === productoId);
                if (producto) {
                    this.agregarAlCarrito(producto);
                    document.getElementById('buscar-producto').value = '';
                    this.hideSuggestions();
                }
            });
        });
    }

    /**
     * Oculta sugerencias
     */
    hideSuggestions() {
        const container = document.getElementById('producto-suggestions');
        container.classList.add('hidden');
        container.innerHTML = '';
    }

    // ==========================================
    // INTEGRACIÓN CON SCANNER
    // ==========================================

    /**
     * Callback cuando se escanea un código de barras
     */
    async onBarcodeScanned(codigo) {
        console.log('🔍 Buscando producto con código:', codigo);

        const producto = await database.getProductoPorCodigo(codigo);

        if (producto) {
            this.agregarAlCarrito(producto);
        } else {
            this.showNotification(`❌ No se encontró producto con código: ${codigo}`, 'error');
        }
    }

    // ==========================================
    // EVENTOS Y UTILIDADES
    // ==========================================

    /**
     * Configura los event listeners
     */
    setupEventListeners() {
        // Formulario de producto (solo existe en inventario.html)
        const formProducto = document.getElementById('form-producto');
        if (formProducto) {
            formProducto.addEventListener('submit', this.agregarProducto.bind(this));
        }

        // Búsqueda de productos
        const buscarInput = document.getElementById('buscar-producto');
        if (buscarInput) {
            buscarInput.addEventListener('input', (e) => {
                this.buscarProductos(e.target.value);
            });
        }

        // Ocultar sugerencias al hacer clic fuera
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.buscar-producto-input')) {
                this.hideSuggestions();
            }
        });

        // Botones del carrito
        const btnFinalizarVenta = document.getElementById('btn-finalizar-venta');
        if (btnFinalizarVenta) {
            btnFinalizarVenta.addEventListener('click', this.finalizarVenta.bind(this));
        }

        const btnLimpiarCarrito = document.getElementById('btn-limpiar-carrito');
        if (btnLimpiarCarrito) {
            btnLimpiarCarrito.addEventListener('click', this.limpiarCarrito.bind(this));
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
const pos = new POS();

// Inicializar cuando el DOM esté listo
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => pos.init());
} else {
    pos.init();
}

// Exportar para uso global
window.pos = pos;
