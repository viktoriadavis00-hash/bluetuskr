import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateWarehouseForLevel, getPremiumProductsForLevel } from '@/pages/admin/ProductWarehouse';
import { getCarouselProducts } from '@/lib/contentStore';
import {
  bundledWarehouseProductPhotos,
  getWarehouseProductPhoto,
} from '@/lib/warehouseProductPhotos';

const bundledImageNames = new Map(bundledWarehouseProductPhotos.map(photo => [photo.image, photo.name]));

describe('warehouse product photos', () => {
  beforeEach(() => {
    const storedValues = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storedValues.get(key) ?? null,
      setItem: (key: string, value: string) => storedValues.set(key, String(value)),
      removeItem: (key: string) => storedValues.delete(key),
      clear: () => storedValues.clear(),
      key: (index: number) => Array.from(storedValues.keys())[index] ?? null,
      get length() {
        return storedValues.size;
      },
    });
  });

  it.each([
    ['normal', 30],
    ['silver', 35],
    ['gold', 40],
    ['platinum', 50],
    ['diamond', 55],
  ] as const)('uses matching bundled photos without exceeding %s group limits', (level, limit) => {
    const days = generateWarehouseForLevel(level);
    const products = Object.values(days).flatMap(({ a, b }) => [...a, ...b]);

    expect(Object.keys(days)).toHaveLength(5);
    for (const { a, b } of Object.values(days)) {
      expect(a).toHaveLength(limit);
      expect(b).toHaveLength(limit);
      for (const product of [...a, ...b]) {
        const photoName = bundledImageNames.get(product.image);
        expect(photoName && product.name.includes(photoName)).toBe(true);
      }
    }

    if (level === 'normal') {
      const baseProduct = products.find(product => product.name === 'Phone Silicone Case');
      const variant = products.find(product => product.name === 'Premium Phone Silicone Case');

      expect(baseProduct?.image).toBe(getWarehouseProductPhoto(level, 'Phone Silicone Case'));
      expect(variant?.image).toBe(baseProduct?.image);
      expect(products.every(product => product.price >= 10 && product.price <= 45)).toBe(true);
      expect(new Set(products.map(product => product.price)).size).toBeGreaterThan(1);
    }
  });

  it.each(['normal', 'silver', 'gold', 'platinum', 'diamond'] as const)(
    'matches both names and images for %s premium combos',
    level => {
      for (const combo of getPremiumProductsForLevel(level)) {
        expect(bundledImageNames.get(combo.image)).toBe(combo.name);
        expect(bundledImageNames.get(combo.image2)).toBe(combo.name2);
      }
    }
  );

  it.each(['normal', 'silver', 'gold', 'platinum', 'diamond'] as const)(
    'matches carousel product names to bundled photos for %s',
    level => {
      const products = getCarouselProducts(level);

      expect(products).toHaveLength(16);
      for (const product of products) {
        expect(bundledImageNames.get(product.image)).toBe(product.title);
      }
    }
  );

  it('preserves custom carousel images and titles', () => {
    const customizedProduct = {
      ...getCarouselProducts('platinum')[0],
      title: 'Custom product',
      image: 'data:image/png;base64,custom-upload',
    };
    localStorage.setItem('dm_carousel_products_platinum', JSON.stringify([customizedProduct]));

    expect(getCarouselProducts('platinum')[0]).toEqual(customizedProduct);
  });

  it('updates legacy default carousel photos to the matching bundled product', () => {
    const [bundledProduct] = getCarouselProducts('normal');
    const legacyProduct = {
      ...bundledProduct,
      title: 'Premium Wireless Headphones',
      image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=200&h=200&fit=crop',
    };
    localStorage.setItem('dm_carousel_products_normal', JSON.stringify([legacyProduct]));

    expect(getCarouselProducts('normal')[0]).toEqual({
      ...legacyProduct,
      title: bundledProduct.title,
      image: bundledProduct.image,
    });
  });
});
