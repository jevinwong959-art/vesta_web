import { BadRequestException } from "@nestjs/common";

export class TradeFieldError extends BadRequestException {
  constructor(
    message: string,
    readonly field: string,
  ) {
    super(message);
  }
}

// Preserve the existing message for older clients while exposing a stable key and field.
const messages: Record<
  string,
  { code: string; field?: string; english: string }
> = {
  "该账号名不可用，请更换": {
    code: "username_unavailable",
    field: "username",
    english: "This username is unavailable. Choose another one.",
  },
  "请再次输入新密码；若未显示确认框，请刷新页面": {
    code: "password_confirmation_required",
    field: "confirmPassword",
    english:
      "Confirm your new password. Refresh this page if the confirmation field is missing.",
  },
  两次输入的新密码不一致: {
    code: "password_mismatch",
    field: "confirmPassword",
    english: "The new passwords do not match.",
  },
  请从个人账号菜单修改自己的密码: {
    code: "self_reset_denied",
    english: "Change your own password from your account menu.",
  },
  账号不存在: {
    code: "account_not_found",
    english: "This account no longer exists.",
  },
  当前密码不正确: {
    code: "invalid_current_password",
    field: "currentPassword",
    english: "The current password is incorrect.",
  },
  新密码与当前密码相同: {
    code: "password_unchanged",
    field: "newPassword",
    english: "Choose a password different from your current password.",
  },
  "报价行已更新，请刷新后重新核对": {
    code: "quote_changed",
    english: "This quote line changed. Refresh and review the price again.",
  },
  "提成预览已更新，请刷新后重新核对": {
    code: "commission_changed",
    english:
      "The rate or payable commission changed. Refresh and review before locking.",
  },
  "海运费用已更新，请刷新后重新核对": {
    code: "freight_changed",
    english: "The freight charge changed. Refresh and review before approval.",
  },
  到期日早于开票日: {
    code: "invoice_due",
    field: "due",
    english: "Choose a due date on or after the invoice date.",
  },
  到达日期早于起运日期: {
    code: "freight_eta",
    field: "eta",
    english: "Choose an arrival date on or after departure.",
  },
  该供应商发票已登记: {
    code: "duplicate_invoice",
    field: "invoice",
    english: "This invoice is already recorded for this supplier.",
  },
  币种或收款方不一致: {
    code: "invoice_currency",
    field: "currency",
    english: "The currency and payee must match the selected bill.",
  },
  已确认费用不可改写: {
    code: "freight_approved",
    english: "Approved freight charges cannot be edited.",
  },
  货代工作号重复: {
    code: "freight_job",
    field: "workNo",
    english: "This forwarder already has a charge with that job number.",
  },
  负责人无效: {
    code: "assignee_invalid",
    field: "handler",
    english: "Select an active staff account.",
  },
  "请选择 5MB 内 PDF": {
    code: "pdf_size",
    field: "content",
    english: "Choose a PDF no larger than 5 MB.",
  },
  "PDF 无效": {
    code: "pdf_invalid",
    field: "content",
    english: "The PDF could not be opened. Choose a valid PDF.",
  },
  请选择有效内部账号: {
    code: "account_invalid",
    field: "id",
    english: "Select an active staff account.",
  },
  付款参考号已用于其他流水: {
    code: "payment_reference",
    field: "reference",
    english: "This reference belongs to a different payment.",
  },
  分摊重复或超过汇款金额: {
    code: "allocation_total",
    field: "amount",
    english:
      "Use each bill once and keep allocations within the remittance amount.",
  },
  请先确认海运费: {
    code: "freight_pending",
    field: "id",
    english: "Approve the freight charge before recording payment.",
  },
  付款超过未付余额: {
    code: "payable_balance",
    field: "amount",
    english: "Payment exceeds the outstanding amount.",
  },
  已锁定订单提成类别: {
    code: "category_locked",
    field: "category",
    english: "The commission category for this order is locked.",
  },
  提成付款参考号重复: {
    code: "payout_reference",
    field: "reference",
    english: "This commission payment reference is already in use.",
  },
  超过可发提成: {
    code: "payout_amount",
    field: "amount",
    english: "The amount exceeds the available commission.",
  },
  请选择任务: { code: "task_missing", field: "id", english: "Select a task." },
  请选择团队内负责人: {
    code: "task_assignee",
    field: "assignee",
    english: "Select an assignee from the team.",
  },
  负责人没有该客户权限: {
    code: "task_customer",
    field: "assignee",
    english: "The assignee does not have access to this customer.",
  },
  请选择可编辑的报价草稿: {
    code: "quote_draft",
    field: "id",
    english: "Select an editable quotation draft.",
  },
  报价行不存在: {
    code: "quote_line",
    field: "product",
    english: "This quotation line no longer exists.",
  },
  "请核对箱规、箱数、费用及利润": {
    code: "carton_inputs",
    english: "Check carton dimensions, quantity, charges and profit.",
  },
  箱数乘计价单位数须等于本行数量: {
    code: "carton_quantity",
    field: "quantity",
    english:
      "Cartons multiplied by pricing units per carton must match the line quantity.",
  },
  核价后的报价金额无效: {
    code: "quote_amount",
    english: "The resulting quotation total is outside the allowed range.",
  },
  交易号已登记: {
    code: "receipt_reference",
    field: "transaction",
    english: "This bank reference is already recorded.",
  },
  超过订单未结余额: {
    code: "order_balance",
    field: "amount",
    english: "The amount exceeds the order balance.",
  },
  订单不在可收款状态: {
    code: "receipt_closed",
    field: "order",
    english: "Select an order that can receive payments.",
  },
  币种不一致: {
    code: "currency_mismatch",
    field: "currency",
    english: "The currencies do not match.",
  },
  请选择正确的付款客户: {
    code: "payment_customer",
    field: "customer",
    english: "Select the paying customer for this order.",
  },
  已核实预付款不足: {
    code: "deposit_low",
    field: "id",
    english: "The verified deposit is insufficient to release this order.",
  },
  请先核实预付款并释放履约: {
    code: "release_required",
    field: "line",
    english: "Verify the deposit and release the order first.",
  },
  订单状态不允许生产: {
    code: "production_closed",
    field: "id",
    english: "This order cannot be released in its current state.",
  },
  订单不在履约状态: {
    code: "fulfillment_closed",
    field: "line",
    english: "This order is no longer open for fulfillment.",
  },
  订单无此商品: {
    code: "product_missing",
    field: "line",
    english: "Select a product on this order.",
  },
  海运请填写柜号: {
    code: "container_required",
    field: "container",
    english: "Enter the container number for sea freight.",
  },
  发货超过已生产数量: {
    code: "ship_quantity",
    field: "qty",
    english: "Shipment quantity exceeds the available units.",
  },
  预留库存不足: {
    code: "stock_reserved",
    field: "qty",
    english: "There is insufficient reserved stock.",
  },
  生产超过订单数量: {
    code: "production_quantity",
    field: "qty",
    english: "Production exceeds the remaining order quantity.",
  },
  幂等键冲突: {
    code: "request_conflict",
    english:
      "This submission was already used with different details. Reopen the draft.",
  },
  幂等键已用于其他操作: {
    code: "operation_conflict",
    english: "This submission was used for another action. Reopen the draft.",
  },
};
export function tradeErrorDetails(message: string) {
  return messages[message] || {};
}
