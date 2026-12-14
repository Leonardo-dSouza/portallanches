import type { ApiClient, HttpMethod } from './api-client';
import { createProductApi } from './product-api';

class RecordingProductClient implements ApiClient {
  readonly calls: { method: HttpMethod; path: string; body?: unknown }[] = [];

  async request<T>(method: HttpMethod, path: string, body?: unknown) {
    this.calls.push({ method, path, body });
    return undefined as T;
  }
}

describe('createProductApi', () => {
  it('categoria: nome solto vira { name } e as escolhas vão cada uma na sua rota', async () => {
    const api = new RecordingProductClient();
    const products = createProductApi(api);
    await products.listCategories();
    await products.createCategory('Bebidas');
    await products.updateCategory(3, { name: 'Lanches', active: false });
    await products.reorderCategories([2, 1]);
    await products.setAddonCategory(1, 5);
    await products.setChoiceCategory(2, null);
    expect(api.calls).toEqual([
      { method: 'GET', path: '/product-categories', body: undefined },
      {
        method: 'POST',
        path: '/product-categories',
        body: { name: 'Bebidas' },
      },
      {
        method: 'PUT',
        path: '/product-categories/3',
        body: { name: 'Lanches', active: false },
      },
      {
        method: 'PUT',
        path: '/product-categories/order',
        body: { ids: [2, 1] },
      },
      {
        method: 'PUT',
        path: '/product-categories/1/addon-category',
        body: { addonCategoryId: 5 },
      },
      {
        method: 'PUT',
        path: '/product-categories/2/choice-category',
        body: { choiceCategoryId: null },
      },
    ]);
  });

  it('ordem das teclas e produto: sem id cria (POST), com id substitui (PUT)', async () => {
    const api = new RecordingProductClient();
    const products = createProductApi(api);
    const input = { name: 'X Tudo' } as Parameters<
      typeof products.saveProduct
    >[1];
    await products.listProductOrder(4);
    await products.reorderProducts(4, [9, 8]);
    await products.listProducts();
    await products.saveProduct(null, input);
    await products.saveProduct(7, input);
    expect(api.calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'GET /product-categories/4/product-order',
      'PUT /product-categories/4/product-order',
      'GET /products',
      'POST /products',
      'PUT /products/7',
    ]);
    expect(api.calls[1].body).toEqual({ ids: [9, 8] });
  });
});
