import { createApi } from './http';
import { PaginatedResponse } from '../types/meta';
import {
  CustomerSummary,
  FavouriteProduct,
  NewOrderRequest,
  OrderSummary,
  OrderView,
  ProductHistory,
  ProductInfo,
} from '../types/orderEntry';

const api = createApi('/api/v1/order-entry');
const enc = encodeURIComponent;

export async function getCustomerSummary(customerId: string): Promise<CustomerSummary> {
  return (await api.get<CustomerSummary>(`/customers/${enc(customerId)}/summary`)).data;
}

export async function getCustomerOrders(customerId: string, page = 1, limit = 10): Promise<PaginatedResponse<OrderSummary>> {
  return (await api.get<PaginatedResponse<OrderSummary>>(`/customers/${enc(customerId)}/orders`, { params: { page, limit } })).data;
}

export async function getCustomerFavourites(customerId: string): Promise<FavouriteProduct[]> {
  return (await api.get<FavouriteProduct[]>(`/customers/${enc(customerId)}/favourites`)).data;
}

export async function getOrder(orderId: number): Promise<OrderView> {
  return (await api.get<OrderView>(`/orders/${orderId}`)).data;
}

export async function createOrder(order: NewOrderRequest): Promise<OrderView> {
  return (await api.post<OrderView>('/orders', order)).data;
}

export interface ProductSearchParams {
  q?: string;
  categoryId?: number;
  includeDiscontinued?: boolean;
  inStockOnly?: boolean;
  page?: number;
  limit?: number;
}

export async function searchProducts(params: ProductSearchParams): Promise<PaginatedResponse<ProductInfo>> {
  return (await api.get<PaginatedResponse<ProductInfo>>('/products', { params })).data;
}

export async function getProductHistory(productId: number): Promise<ProductHistory> {
  return (await api.get<ProductHistory>(`/products/${productId}/history`)).data;
}
