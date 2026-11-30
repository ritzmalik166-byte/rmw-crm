/** Loads Razorpay Checkout once and opens it for a server-created order. Resolves with the success response, rejects on failure/close. */
function loadCheckout() {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export async function openRazorpayCheckout(order, { description }) {
  if (!(await loadCheckout())) throw new Error('Could not load Razorpay. Check your connection or ad blocker.');
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'RMW CRM',
      description,
      prefill: order.prefill,
      theme: { color: '#0a2540' },
      handler: (resp) => resolve(resp),
      modal: { ondismiss: () => reject(Object.assign(new Error('Payment cancelled'), { cancelled: true })) },
    });
    rzp.on('payment.failed', (r) => reject(new Error(r?.error?.description || 'Payment failed')));
    rzp.open();
  });
}
