/**
 * Sistema de Detección de Scanner de Códigos de Barras
 * ====================================================
 * Soporta múltiples tipos de scanners:
 * - USB (HID Keyboard mode) - Funciona automáticamente
 * - Bluetooth (HID mode) - Funciona automáticamente
 * - Bluetooth (SPP mode) - Requiere emparejamiento manual
 * 
 * FUNCIONAMIENTO:
 * - Los scanners USB/Bluetooth en modo HID emiten caracteres muy rápido (<50ms entre teclas)
 * - La escritura manual normal toma >100ms entre caracteres
 * - Detecta patrones de entrada rápida y emite un evento personalizado
 * - Soporta conexión Bluetooth nativa del navegador para scanners SPP
 */

class BarcodeScanner {
    constructor() {
        this.buffer = '';
        this.lastKeyTime = 0;
        this.listening = false;
        this.callback = null;
        this.bufferClearTimer = null;

        // Bluetooth
        this.bluetoothDevice = null;
        this.bluetoothCharacteristic = null;
        this.bluetoothConnected = false;
    }

    /**
     * Inicializa el detector de scanner
     * @param {Function} onBarcodeScanned - Callback cuando se detecta un código
     */
    init(onBarcodeScanned) {
        if (this.listening) {
            console.warn('⚠️  BarcodeScanner ya está inicializado');
            return;
        }

        this.callback = onBarcodeScanned;
        this.listening = true;

        // Listener global de teclado (USB y Bluetooth HID)
        document.addEventListener('keypress', this.handleKeyPress.bind(this));

        console.log('🔍 BarcodeScanner inicializado');
        console.log('📱 Soporta: USB, Bluetooth HID, Bluetooth SPP');
    }

    /**
     * Maneja cada tecla presionada (USB y Bluetooth HID)
     * @param {KeyboardEvent} event - Evento de teclado
     */
    handleKeyPress(event) {
        // Ignorar si hay un input/textarea enfocado (excepto búsqueda de productos)
        const activeElement = document.activeElement;
        const isInputField = activeElement &&
            (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA');

        // Permitir scanner solo si no hay campo activo o es el campo de búsqueda
        const isSearchField = activeElement && activeElement.id === 'buscar-producto';

        if (isInputField && !isSearchField) {
            return;
        }

        const currentTime = Date.now();
        const timeDiff = currentTime - this.lastKeyTime;

        // Si es Enter, verificar si tenemos un código válido
        if (event.key === 'Enter') {
            if (this.buffer.length >= CONFIG.SCANNER.MIN_BARCODE_LENGTH) {
                this.processScan(this.buffer.trim());
            }
            this.clearBuffer();
            return;
        }

        // Si el tiempo entre teclas es muy largo, limpiar buffer (escritura manual)
        if (timeDiff > CONFIG.SCANNER.MAX_TIME_BETWEEN_CHARS && this.buffer.length > 0) {
            this.clearBuffer();
        }

        // Agregar caracter al buffer
        this.buffer += event.key;
        this.lastKeyTime = currentTime;

        // Prevenir que el Enter dispare acciones en formularios
        if (event.key === 'Enter') {
            event.preventDefault();
        }

        // Establecer timer para limpiar el buffer si no se completa
        this.resetClearTimer();
    }

    // ==========================================
    // BLUETOOTH SPP MODE (Conexión Manual)
    // ==========================================

    /**
     * Conecta a un scanner Bluetooth SPP manualmente
     * Nota: Solo funciona en navegadores que soporten Web Bluetooth API
     */
    async connectBluetoothScanner() {
        if (!navigator.bluetooth) {
            alert('❌ Tu navegador no soporta Web Bluetooth.\n\nUsa Chrome, Edge o Opera en Android/Windows/Mac.\n\nAlternativamente, empareja tu scanner Bluetooth en modo HID desde la configuración del sistema.');
            return false;
        }

        try {
            console.log('🔍 Buscando dispositivos Bluetooth...');

            // Solicitar dispositivo Bluetooth
            this.bluetoothDevice = await navigator.bluetooth.requestDevice({
                acceptAllDevices: true,
                optionalServices: ['battery_service', 'generic_access']
            });

            console.log('📱 Conectando a:', this.bluetoothDevice.name);

            // Conectar al dispositivo
            const server = await this.bluetoothDevice.gatt.connect();
            console.log('✅ Conectado a servidor GATT');

            // Intentar obtener servicio de batería (común en scanners)
            try {
                const service = await server.getPrimaryService('battery_service');
                const characteristic = await service.getCharacteristic('battery_level');

                // Suscribirse a notificaciones
                await characteristic.startNotifications();
                characteristic.addEventListener('characteristicvaluechanged',
                    this.handleBluetoothData.bind(this));

                this.bluetoothCharacteristic = characteristic;
                this.bluetoothConnected = true;

                console.log('✅ Scanner Bluetooth conectado exitosamente');
                this.showNotification('✅ Scanner Bluetooth conectado', 'success');
                return true;

            } catch (error) {
                console.log('ℹ️  No se pudo conectar al servicio de datos');
                console.log('💡 Intenta emparejar el scanner en modo HID desde la configuración Bluetooth de tu sistema');
                this.showNotification('💡 Empareja el scanner en modo HID desde Configuración Bluetooth', 'warning');
                return false;
            }

        } catch (error) {
            console.error('❌ Error al conectar Bluetooth:', error);

            if (error.name === 'NotFoundError') {
                this.showNotification('❌ No se encontró ningún dispositivo', 'error');
            } else {
                this.showNotification('❌ Error al conectar: ' + error.message, 'error');
            }

            return false;
        }
    }

    /**
     * Maneja datos recibidos del scanner Bluetooth SPP
     * @param {Event} event - Evento de cambio de característica
     */
    handleBluetoothData(event) {
        const value = event.target.value;
        const decoder = new TextDecoder('utf-8');
        const data = decoder.decode(value);

        console.log('📱 Datos Bluetooth recibidos:', data);

        // Procesar el código
        if (data && data.trim().length >= CONFIG.SCANNER.MIN_BARCODE_LENGTH) {
            this.processScan(data.trim());
        }
    }

    /**
     * Desconecta el scanner Bluetooth
     */
    disconnectBluetoothScanner() {
        if (this.bluetoothDevice && this.bluetoothDevice.gatt.connected) {
            this.bluetoothDevice.gatt.disconnect();
            this.bluetoothConnected = false;
            console.log('🔌 Scanner Bluetooth desconectado');
            this.showNotification('🔌 Scanner Bluetooth desconectado', 'info');
        }
    }

    /**
     * Verifica el estado de la conexión Bluetooth
     */
    getBluetoothStatus() {
        return {
            supported: !!navigator.bluetooth,
            connected: this.bluetoothConnected,
            deviceName: this.bluetoothDevice ? this.bluetoothDevice.name : null
        };
    }

    // ==========================================
    // FUNCIONES COMUNES
    // ==========================================

    /**
     * Procesa un código escaneado
     * @param {string} codigo - Código de barras detectado
     */
    processScan(codigo) {
        console.log('📷 Código escaneado:', codigo);

        // Emitir evento personalizado
        const event = new CustomEvent('barcode-scanned', {
            detail: { codigo }
        });
        document.dispatchEvent(event);

        // Llamar callback si existe
        if (this.callback) {
            this.callback(codigo);
        }

        // Limpiar el campo de búsqueda si existe
        const searchInput = document.getElementById('buscar-producto');
        if (searchInput) {
            searchInput.value = '';
        }
    }

    /**
     * Limpia el buffer de caracteres
     */
    clearBuffer() {
        this.buffer = '';
        this.lastKeyTime = 0;
    }

    /**
     * Reinicia el timer de limpieza del buffer
     */
    resetClearTimer() {
        if (this.bufferClearTimer) {
            clearTimeout(this.bufferClearTimer);
        }

        this.bufferClearTimer = setTimeout(() => {
            this.clearBuffer();
        }, CONFIG.SCANNER.BUFFER_CLEAR_TIMEOUT);
    }

    /**
     * Detiene el detector de scanner
     */
    stop() {
        if (!this.listening) return;

        document.removeEventListener('keypress', this.handleKeyPress.bind(this));
        this.listening = false;
        this.clearBuffer();

        if (this.bufferClearTimer) {
            clearTimeout(this.bufferClearTimer);
        }

        // Desconectar Bluetooth si está conectado
        this.disconnectBluetoothScanner();

        console.log('🛑 BarcodeScanner detenido');
    }

    /**
     * Simula un escaneo (útil para pruebas)
     * @param {string} codigo - Código a simular
     */
    simulateScan(codigo) {
        console.log('🧪 Simulando escaneo:', codigo);
        this.processScan(codigo);
    }

    /**
     * Muestra una notificación al usuario
     * @param {string} message - Mensaje a mostrar
     * @param {string} type - Tipo de notificación (success, error, warning, info)
     */
    showNotification(message, type = 'info') {
        // Crear notificación simple
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 15px 20px;
            background: ${type === 'success' ? '#16a34a' : type === 'error' ? '#dc2626' : type === 'warning' ? '#f59e0b' : '#0891b2'};
            color: white;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            z-index: 10000;
            animation: slideIn 0.3s ease-out;
        `;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease-out';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

// Crear instancia global
window.BarcodeScanner = new BarcodeScanner();
