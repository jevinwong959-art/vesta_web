export class HttpException extends Error {
  constructor(message, status) { super(message); this.status = status; }
  getStatus() { return this.status; }
}
export class BadRequestException extends HttpException {
  constructor(message = "请求无效 / Invalid request") { super(message, 400); }
}
export class ForbiddenException extends HttpException {
  constructor(message = "无权执行此操作 / Access denied") { super(message, 403); }
}
export class NotFoundException extends HttpException {
  constructor(message = "记录不存在 / Not found") { super(message, 404); }
}
export class UnauthorizedException extends HttpException {
  constructor(message = "请先登录 / Please sign in") { super(message, 401); }
}
