/**
 * Servicio de Imágenes de Productos
 * ===================================
 * Obtiene imágenes de productos automáticamente usando APIs públicas
 * basadas en códigos de barras.
 */

class ProductImageService {
    constructor() {
        // APIs disponibles para obtener información de productos
        this.apis = [
            {
                name: 'Open Food Facts',
                url: (barcode) => `https://world.openfoodfacts.org/api/v0/product/${barcode}.json`,
                extractImage: (data) => data?.product?.image_url || data?.product?.image_front_url,
                extractName: (data) => data?.product?.product_name,
                categories: ['food', 'beverages']
            },
            {
                name: 'UPCitemdb',
                url: (barcode) => `https://api.upcitemdb.com/prod/trial/lookup?upc=${barcode}`,
                extractImage: (data) => data?.items?.[0]?.images?.[0],
                extractName: (data) => data?.items?.[0]?.title,
                categories: ['general']
            }
        ];

        // Imagen por defecto si no se encuentra ninguna
        this.defaultImage = 'https://via.placeholder.com/200x200/8b5cf6/ffffff?text=Sin+Imagen';
    }

    /**
     * Obtiene la imagen de un producto por su código de barras
     * @param {string} barcode - Código de barras del producto
     * @returns {Promise<Object>} Objeto con URL de imagen y nombre del producto
     */
    async getProductInfo(barcode) {
        console.log(`🔍 Buscando información para código: ${barcode}`);

        // Intentar con cada API en orden
        for (const api of this.apis) {
            try {
                const response = await fetch(api.url(barcode));

                if (!response.ok) {
                    console.log(`⚠️ ${api.name}: No encontrado (${response.status})`);
                    continue;
                }

                const data = await response.json();
                const imageUrl = api.extractImage(data);
                const productName = api.extractName(data);

                if (imageUrl) {
                    console.log(`✅ Imagen encontrada en ${api.name}`);
                    return {
                        imageUrl: imageUrl,
                        suggestedName: productName || null,
                        source: api.name
                    };
                }
            } catch (error) {
                console.log(`❌ Error con ${api.name}:`, error.message);
                continue;
            }
        }

        // Si no se encontró en ninguna API, usar imagen por defecto
        console.log('📷 Usando imagen por defecto');
        return {
            imageUrl: this.defaultImage,
            suggestedName: null,
            source: 'default'
        };
    }

    /**
     * Genera una imagen de placeholder personalizada
     * @param {string} text - Texto a mostrar en el placeholder
     * @param {string} color - Color de fondo (hex sin #)
     * @returns {string} URL de la imagen placeholder
     */
    getPlaceholder(text = 'Producto', color = '8b5cf6') {
        const encodedText = encodeURIComponent(text);
        return `https://via.placeholder.com/200x200/${color}/ffffff?text=${encodedText}`;
    }

    /**
     * Valida si una URL de imagen es accesible
     * @param {string} url - URL de la imagen
     * @returns {Promise<boolean>} True si la imagen es válida
     */
    async validateImageUrl(url) {
        try {
            const response = await fetch(url, { method: 'HEAD' });
            return response.ok && response.headers.get('content-type')?.startsWith('image/');
        } catch (error) {
            return false;
        }
    }
}

// Crear instancia global
const productImageServiceInstance = new ProductImageService();

// Exportar tanto la clase como métodos estáticos que usan la instancia
window.ProductImageService = ProductImageService;
window.productImageService = productImageServiceInstance;

// Agregar métodos estáticos para compatibilidad
ProductImageService.getProductInfo = (barcode) => productImageServiceInstance.getProductInfo(barcode);
ProductImageService.getPlaceholder = (text, color) => productImageServiceInstance.getPlaceholder(text, color);
ProductImageService.validateImageUrl = (url) => productImageServiceInstance.validateImageUrl(url);
