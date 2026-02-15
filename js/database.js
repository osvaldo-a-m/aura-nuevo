/**
 * Capa de Abstracción de Base de Datos
 * =====================================
 * Maneja todas las operaciones CRUD de productos con soporte para:
 * - Supabase (modo online)
 * - localStorage (modo offline/fallback)
 * - Sincronización automática cuando vuelve la conexión
 */

class Database {
    constructor() {
        this.supabase = null;
        this.isOnline = false;
        this.subscribers = [];
        this.syncInterval = null;
    }

    /**
     * Inicializa la base de datos
     */
    async init() {
        this.supabase = await SupabaseService.init();
        this.isOnline = SupabaseService.isOnline();

        // Si estamos online, intentar sincronizar cambios pendientes
        if (this.isOnline) {
            await this.syncPendingChanges();
            this.subscribeToRealtimeChanges();
        } else {
            // Si estamos offline, intentar reconectar cada X minutos
            this.startSyncRetry();
        }

        console.log(this.isOnline ? '🌐 Modo: ONLINE (Supabase)' : '💾 Modo: OFFLINE (localStorage)');
    }

    // ==========================================
    // OPERACIONES CRUD
    // ==========================================

    /**
     * Obtiene todos los productos
     * @returns {Promise<Array>} Lista de productos
     */
    async getProductos() {
        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.SUPABASE.TABLE_NAME)
                    .select('*')
                    .order('nombre', { ascending: true });

                if (error) throw error;

                // Actualizar cache local
                this.saveToLocalStorage(data);
                return data || [];
            } catch (error) {
                console.error('Error al obtener productos de Supabase:', error);
                return this.getFromLocalStorage();
            }
        } else {
            return this.getFromLocalStorage();
        }
    }

    /**
     * Busca un producto por código de barras
     * @param {string} codigo - Código de barras
     * @returns {Promise<Object|null>} Producto encontrado o null
     */
    async getProductoPorCodigo(codigo) {
        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.SUPABASE.TABLE_NAME)
                    .select('*')
                    .eq('codigo_barras', codigo)
                    .single();

                if (error && error.code !== 'PGRST116') throw error; // PGRST116 = not found
                return data || null;
            } catch (error) {
                console.error('Error al buscar producto:', error);
                return this.searchInLocalStorage(codigo);
            }
        } else {
            return this.searchInLocalStorage(codigo);
        }
    }

    /**
     * Agrega un nuevo producto
     * @param {Object} producto - Datos del producto
     * @returns {Promise<Object>} Producto creado
     */
    async addProducto(producto) {
        const nuevoProducto = {
            codigo_barras: producto.codigo_barras,
            nombre: producto.nombre,
            precio: parseFloat(producto.precio),
            stock: parseInt(producto.stock),
            created_at: new Date().toISOString()
        };

        // Campos adicionales que se guardan solo en localStorage
        const camposLocales = {
            image_url: producto.image_url || null,
            costo_proveedor: parseFloat(producto.costo_proveedor) || 0
        };

        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.SUPABASE.TABLE_NAME)
                    .insert([nuevoProducto])
                    .select()
                    .single();

                if (error) throw error;

                // Combinar datos de Supabase con campos locales
                const productoCompleto = { ...data, ...camposLocales };

                // Actualizar cache local con campos adicionales
                const productos = this.getFromLocalStorage();
                productos.push(productoCompleto);
                this.saveToLocalStorage(productos);

                return productoCompleto;
            } catch (error) {
                console.error('Error al agregar producto:', error);
                // Guardar en pendientes para sincronizar después
                this.savePendingChange('insert', nuevoProducto);
                throw error;
            }
        } else {
            // Modo offline: generar ID temporal y guardar localmente
            const productoCompleto = { ...nuevoProducto, ...camposLocales, id: 'temp_' + Date.now() };
            const productos = this.getFromLocalStorage();
            productos.push(productoCompleto);
            this.saveToLocalStorage(productos);

            // Guardar para sincronizar después
            this.savePendingChange('insert', nuevoProducto);

            return productoCompleto;
        }
    }

    /**
     * Actualiza el stock de un producto
     * @param {string} id - ID del producto
     * @param {number} nuevaCantidad - Nueva cantidad de stock
     * @returns {Promise<Object>} Producto actualizado
     */
    async updateStock(id, nuevaCantidad) {
        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.SUPABASE.TABLE_NAME)
                    .update({ stock: nuevaCantidad })
                    .eq('id', id)
                    .select()
                    .single();

                if (error) throw error;

                // Actualizar cache local
                this.updateInLocalStorage(id, { stock: nuevaCantidad });

                return data;
            } catch (error) {
                console.error('Error al actualizar stock:', error);
                this.savePendingChange('update', { id, stock: nuevaCantidad });
                throw error;
            }
        } else {
            // Modo offline
            this.updateInLocalStorage(id, { stock: nuevaCantidad });
            this.savePendingChange('update', { id, stock: nuevaCantidad });

            const productos = this.getFromLocalStorage();
            return productos.find(p => p.id === id);
        }
    }

    /**
     * Elimina un producto
     * @param {string} id - ID del producto
     * @returns {Promise<boolean>} True si se eliminó correctamente
     */
    async deleteProducto(id) {
        if (this.isOnline) {
            try {
                const { error } = await this.supabase
                    .from(CONFIG.SUPABASE.TABLE_NAME)
                    .delete()
                    .eq('id', id);

                if (error) throw error;

                // Eliminar del cache local
                this.deleteFromLocalStorage(id);

                return true;
            } catch (error) {
                console.error('Error al eliminar producto:', error);
                this.savePendingChange('delete', { id });
                throw error;
            }
        } else {
            this.deleteFromLocalStorage(id);
            this.savePendingChange('delete', { id });
            return true;
        }
    }

    // ==========================================
    // SINCRONIZACIÓN EN TIEMPO REAL
    // ==========================================

    /**
     * Suscribe a cambios en tiempo real de Supabase
     */
    subscribeToRealtimeChanges() {
        if (!this.isOnline) return;

        this.supabase
            .channel('productos_changes')
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: CONFIG.SUPABASE.TABLE_NAME
                },
                (payload) => {
                    console.log('🔄 Cambio detectado:', payload);
                    this.notifySubscribers(payload);
                }
            )
            .subscribe();
    }

    /**
     * Permite que otros módulos se suscriban a cambios
     * @param {Function} callback - Función a llamar cuando hay cambios
     */
    onDataChange(callback) {
        this.subscribers.push(callback);
    }

    /**
     * Notifica a todos los suscriptores de un cambio
     * @param {Object} change - Datos del cambio
     */
    notifySubscribers(change) {
        this.subscribers.forEach(callback => callback(change));
    }

    // ==========================================
    // SINCRONIZACIÓN OFFLINE
    // ==========================================

    /**
     * Guarda un cambio pendiente para sincronizar después
     * @param {string} operation - Tipo de operación (insert, update, delete)
     * @param {Object} data - Datos del cambio
     */
    savePendingChange(operation, data) {
        const pending = this.getPendingChanges();
        pending.push({
            operation,
            data,
            timestamp: Date.now()
        });
        localStorage.setItem(CONFIG.STORAGE.PENDING_CHANGES_KEY, JSON.stringify(pending));
    }

    /**
     * Obtiene los cambios pendientes de sincronizar
     * @returns {Array} Cambios pendientes
     */
    getPendingChanges() {
        const pending = localStorage.getItem(CONFIG.STORAGE.PENDING_CHANGES_KEY);
        return pending ? JSON.parse(pending) : [];
    }

    /**
     * Sincroniza los cambios pendientes con Supabase
     */
    async syncPendingChanges() {
        if (!this.isOnline) return;

        const pending = this.getPendingChanges();
        if (pending.length === 0) return;

        console.log(`🔄 Sincronizando ${pending.length} cambios pendientes...`);

        for (const change of pending) {
            try {
                switch (change.operation) {
                    case 'insert':
                        await this.supabase
                            .from(CONFIG.SUPABASE.TABLE_NAME)
                            .insert([change.data]);
                        break;
                    case 'update':
                        await this.supabase
                            .from(CONFIG.SUPABASE.TABLE_NAME)
                            .update(change.data)
                            .eq('id', change.data.id);
                        break;
                    case 'delete':
                        await this.supabase
                            .from(CONFIG.SUPABASE.TABLE_NAME)
                            .delete()
                            .eq('id', change.data.id);
                        break;
                }
            } catch (error) {
                console.error('Error al sincronizar cambio:', error);
            }
        }

        // Limpiar cambios pendientes
        localStorage.removeItem(CONFIG.STORAGE.PENDING_CHANGES_KEY);
        console.log('✅ Sincronización completada');
    }

    /**
     * Inicia reintento de sincronización periódica
     */
    startSyncRetry() {
        this.syncInterval = setInterval(async () => {
            console.log('🔄 Intentando reconectar...');
            await this.init();
        }, CONFIG.STORAGE.SYNC_RETRY_INTERVAL);
    }

    // ==========================================
    // OPERACIONES CON LOCALSTORAGE
    // ==========================================

    /**
     * Obtiene productos del localStorage
     * @returns {Array} Lista de productos
     */
    getFromLocalStorage() {
        const data = localStorage.getItem(CONFIG.STORAGE.PRODUCTOS_KEY);
        return data ? JSON.parse(data) : [];
    }

    /**
     * Guarda productos en localStorage
     * @param {Array} productos - Lista de productos
     */
    saveToLocalStorage(productos) {
        localStorage.setItem(CONFIG.STORAGE.PRODUCTOS_KEY, JSON.stringify(productos));
        localStorage.setItem(CONFIG.STORAGE.LAST_SYNC_KEY, new Date().toISOString());
    }

    /**
     * Busca un producto en localStorage por código
     * @param {string} codigo - Código de barras
     * @returns {Object|null} Producto encontrado
     */
    searchInLocalStorage(codigo) {
        const productos = this.getFromLocalStorage();
        return productos.find(p => p.codigo_barras === codigo) || null;
    }

    /**
     * Actualiza un producto en localStorage
     * @param {string} id - ID del producto
     * @param {Object} updates - Campos a actualizar
     */
    updateInLocalStorage(id, updates) {
        const productos = this.getFromLocalStorage();
        const index = productos.findIndex(p => p.id === id);
        if (index !== -1) {
            productos[index] = { ...productos[index], ...updates };
            this.saveToLocalStorage(productos);
        }
    }

    /**
     * Elimina un producto del localStorage
     * @param {string} id - ID del producto
     */
    deleteFromLocalStorage(id) {
        const productos = this.getFromLocalStorage();
        const filtered = productos.filter(p => p.id !== id);
        this.saveToLocalStorage(filtered);
    }

    // ==========================================
    // OPERACIONES DE PEDIDOS
    // ==========================================

    /**
     * Obtiene todos los pedidos pendientes
     * @returns {Promise<Array>} Lista de pedidos pendientes
     */
    async getPedidosPendientes() {
        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.PEDIDOS.TABLA_PEDIDOS)
                    .select('*')
                    .eq('estado', 'pendiente')
                    .order('created_at', { ascending: false });

                if (error) throw error;
                return data || [];
            } catch (error) {
                console.error('Error al obtener pedidos pendientes:', error);
                return [];
            }
        } else {
            // En modo offline, retornar array vacío
            return [];
        }
    }

    /**
     * Crea un nuevo pedido
     * @param {Object} pedido - Datos del pedido
     * @returns {Promise<Object>} Pedido creado
     */
    async createPedido(pedido) {
        const nuevoPedido = {
            cliente: pedido.cliente,
            productos: pedido.productos, // Array de objetos
            total: parseFloat(pedido.total),
            metodo_pago: pedido.metodo_pago,
            tiempo_llegada: pedido.tiempo_llegada,
            estado: 'pendiente',
            created_at: new Date().toISOString()
        };

        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.PEDIDOS.TABLA_PEDIDOS)
                    .insert([nuevoPedido])
                    .select()
                    .single();

                if (error) throw error;
                return data;
            } catch (error) {
                console.error('Error al crear pedido:', error);
                throw error;
            }
        } else {
            throw new Error('No se pueden crear pedidos en modo offline');
        }
    }

    /**
     * Actualiza el estado de un pedido
     * @param {string} id - ID del pedido
     * @param {string} estado - Nuevo estado (pendiente, completado, cancelado)
     * @returns {Promise<Object>} Pedido actualizado
     */
    async updatePedidoEstado(id, estado) {
        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.PEDIDOS.TABLA_PEDIDOS)
                    .update({ estado })
                    .eq('id', id)
                    .select()
                    .single();

                if (error) throw error;
                return data;
            } catch (error) {
                console.error('Error al actualizar estado del pedido:', error);
                throw error;
            }
        } else {
            throw new Error('No se puede actualizar pedido en modo offline');
        }
    }

    /**
     * Crea un registro de venta
     * @param {Object} venta - Datos de la venta
     * @returns {Promise<Object>} Registro de venta creado
     */
    async createVenta(venta) {
        const nuevaVenta = {
            pedido_id: venta.pedido_id || null,
            total: parseFloat(venta.total),
            metodo_pago: venta.metodo_pago,
            productos: venta.productos,
            created_at: new Date().toISOString()
        };

        if (this.isOnline) {
            try {
                const { data, error } = await this.supabase
                    .from(CONFIG.PEDIDOS.TABLA_VENTAS)
                    .insert([nuevaVenta])
                    .select()
                    .single();

                if (error) throw error;
                return data;
            } catch (error) {
                console.error('Error al crear registro de venta:', error);
                throw error;
            }
        } else {
            throw new Error('No se pueden registrar ventas en modo offline');
        }
    }

    /**
     * Actualiza el stock de múltiples productos
     * @param {Array} updates - Array de objetos {id, cantidad}
     * @returns {Promise<boolean>} True si se actualizó correctamente
     */
    async updateMultipleStock(updates) {
        if (this.isOnline) {
            try {
                // Procesar cada actualización
                for (const update of updates) {
                    const { id, cantidad } = update;

                    // Obtener stock actual
                    const { data: producto, error: fetchError } = await this.supabase
                        .from(CONFIG.SUPABASE.TABLE_NAME)
                        .select('stock')
                        .eq('id', id)
                        .single();

                    if (fetchError) throw fetchError;

                    // Calcular nuevo stock
                    const nuevoStock = producto.stock - cantidad;

                    // Actualizar
                    const { error: updateError } = await this.supabase
                        .from(CONFIG.SUPABASE.TABLE_NAME)
                        .update({ stock: nuevoStock })
                        .eq('id', id);

                    if (updateError) throw updateError;

                    // Actualizar cache local
                    this.updateInLocalStorage(id, { stock: nuevoStock });
                }

                return true;
            } catch (error) {
                console.error('Error al actualizar stock múltiple:', error);
                throw error;
            }
        } else {
            throw new Error('No se puede actualizar stock en modo offline');
        }
    }

    /**
     * Suscribe a cambios en tiempo real de pedidos
     * @param {Function} callback - Función a llamar cuando hay un nuevo pedido
     */
    subscribeToPedidos(callback) {
        if (!this.isOnline) return;

        this.supabase
            .channel('pedidos_changes')
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: CONFIG.PEDIDOS.TABLA_PEDIDOS
                },
                (payload) => {
                    console.log('🔔 Nuevo pedido recibido:', payload);
                    callback(payload.new);
                }
            )
            .subscribe();
    }
}

// Crear instancia global
window.database = new Database();

