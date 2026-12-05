/**
 * dbService.ts
 * Servicio de conexión a la Base de Datos del SINAC para el frontend React.
 * Se conecta al backend Express/PostgreSQL mediante API REST.
 */

export interface Reservacion {
  id?: number;
  codigo_reserva?: string;
  parque_id: string;
  nombre_visitante: string;
  email_visitante: string;
  telefono_visitante?: string;
  cantidad_visitantes: number;
  fecha_visita: string;
  monto_total?: number;
  estado?: string;
  created_at?: string;
}

// Ruta relativa: funciona en localhost:3001 y en Laravel Cloud (mismo dominio)
const API_BASE_URL = '/api';
export const dbService = {
  /**
   * Guarda una nueva reservación en la Base de Datos.
   */
  async createReservation(data: Omit<Reservacion, 'id' | 'codigo_reserva' | 'created_at'>): Promise<Reservacion> {
    const response = await fetch(`${API_BASE_URL}/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      throw new Error(`Error ${response.status} al guardar la reservación`);
    }

    const result = await response.json();
    return result.data;
  },

  /**
   * Obtiene todas las reservaciones guardadas en la Base de Datos.
   */
  async getReservations(): Promise<Reservacion[]> {
    const response = await fetch(`${API_BASE_URL}/reservations`);
    if (!response.ok) throw new Error(`Error ${response.status} al consultar reservaciones`);
    const result = await response.json();
    return result.data;
  }
};
