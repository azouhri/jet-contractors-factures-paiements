import { API_BASE } from '@/lib/config';
/**
 * Creates a payment batch from selected advances
 * @param advanceIds Array of advance IDs to include in the batch
 * @param paymentData Optional payment data with specific amounts to apply
 * @param paymentDate Optional payment date (defaults to today)
 * @returns Promise with the API response
 */
export const createAdvancePaymentBatch = async (
  advanceIds: string[],
  paymentData?: { advance_id: string; amount_applied: number }[],
  paymentDate?: string
): Promise<any> => {
  console.log('Creating payment batch for advances:', advanceIds);

  const payload = {
    advance_ids: advanceIds,
    payment_data: paymentData,
    payment_date: paymentDate,
  };

  console.log('Payment batch payload:', payload);

  // Get API URL from environment or use fallback
  const API_URL = API_BASE;

  try {
    const response = await fetch(
      `${API_URL}/api/invoicing/create-advance-payment-batch/`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        credentials: 'include', // Important for cookies/authentication
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to create payment batch');
    }

    return await response.json();
  } catch (error) {
    console.error('Error creating advance payment batch:', error);
    throw error;
  }
};
