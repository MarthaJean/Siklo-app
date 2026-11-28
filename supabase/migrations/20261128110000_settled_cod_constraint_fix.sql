-- Allows the settled COD state (paid_amount = total, balance 0) under the
-- payment consistency constraint. Forward-only constraint replacement.
BEGIN;
ALTER TABLE public.checkout_payments DROP CONSTRAINT IF EXISTS checkout_payments_balance_consistent;
ALTER TABLE public.checkout_payments ADD CONSTRAINT checkout_payments_balance_consistent
  CHECK (outstanding_balance >= 0 AND outstanding_balance <= total_amount
         AND paid_amount <= total_amount
         AND (status IN ('pending_payment','voided')
              OR paid_amount = required_initial_amount
              OR (payment_method = 'cod' AND paid_amount = total_amount AND outstanding_balance = 0)));
COMMIT;