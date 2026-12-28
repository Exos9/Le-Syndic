/** Codes are translated for the person in messages/en.json under "errors". */
const STATUS = {
  bad_request: 400,
  not_signed_in: 401,
  not_allowed: 403,
  not_found: 404,
  already_done: 409,
  already_priced: 409,
  already_paid: 409,
  offer_changed: 409,
  not_open: 409,
  next_copy_done: 409,
  undo_expired: 409,
  points_spent: 409,
  not_enough_points: 409,
  own_offer: 403,
  own_task_price: 403,
} as const;

export type ErrorCode = keyof typeof STATUS;

export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode) {
    super(code);
    this.status = STATUS[code];
  }
}
