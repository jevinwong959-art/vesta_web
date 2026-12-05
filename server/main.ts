import { productCopy } from "./product-copy";
import { remittanceStatus } from "./remittance-status";
import "reflect-metadata";
import { tradeErrorDetails, TradeFieldError } from "./trade-errors";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import {
  Module,
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Req,
  Res,
  HttpException,
  BadRequestException,
  ForbiddenException,
  Catch,
  ExceptionFilter,
  ArgumentsHost,
} from "@nestjs/common";
import { Request, Response, json } from "express";
import type { PoolClient } from "pg";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import express from "express";
import { z, ZodError } from "zod";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import { pool, migrate, read, transaction, uid, type RecordData } from "./db";
import { referenceDate } from "./clock";
import { PDFDocument } from "pdf-lib";
import { quotationPdf } from "./quotation";
import { signatureFields } from "./domain";
import { enqueueMail, deliverMail, notifyCompany } from "./mail";
import { dailyBackup } from "./backup";
import { seed } from "./seed";
import {
  authenticate,
  login,
  allow,
  digest,
  hashPassword,
  verifyPassword,
  replacePassword,
  User,
} from "./auth";
import {
  action,
  listData,
  canCustomer,
  scanReminders,
  customerCatalogue,
  listedInCatalogue,
} from "./domain";
import { referenceRate, scheduledFx } from "./fx";
import { detailView, searchView, businessExport } from "./views";
import { templates, previewImport, commitImport } from "./imports";

const localHttps = process.env.LOCAL_HTTPS_PFX;
const port = Number(process.env.PORT || (localHttps ? 443 : 3100));
const siteOrigin =
  process.env.SITE_ORIGIN ||
  (localHttps
    ? new URL(`https://uat.vestaww.shop:${port}`).origin
    : `http://127.0.0.1:${port}`);
const operating =
  process.env.VESTA_MODE === "operations" ||
  process.env.NODE_ENV === "production";

@Catch()
class Errors implements ExceptionFilter {
  catch(e: any, host: ArgumentsHost) {
    const status =
      e instanceof ZodError
        ? 400
        : e instanceof HttpException
          ? e.getStatus()
          : 500;
    const message =
      e instanceof ZodError
        ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
        : status === 500
          ? "服务异常，请检查本地日志 / Server error"
          : e.message;
    if (status === 500) console.error(e);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({
        message,
        ...(e instanceof ZodError
          ? { code: "invalid_field", field: e.issues[0]?.path[0] }
          : tradeErrorDetails(message)),
        ...(e instanceof TradeFieldError ? { field: e.field } : {}),
      });
  }
}
const attempts = new Map<string, { n: number; at: number }>();
const newUsername = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_-]{2,39}$/);
const passwordFields = {
  newPassword: z.string().min(10).max(128),
  confirmPassword: z.string().max(128).optional(),
};
function verifyConfirmation(values: {
  newPassword: string;
  confirmPassword?: string;
}) {
  if (!values.confirmPassword)
    throw new BadRequestException(
      "请再次输入新密码；若未显示确认框，请刷新页面",
    );
  if (values.newPassword !== values.confirmPassword)
    throw new BadRequestException("两次输入的新密码不一致");
}
async function requireAvailableUsername(client: PoolClient, username: string) {
  const existing = await client.query(
    `SELECT 1 FROM users WHERE username=$1
     UNION ALL
     SELECT 1 FROM records WHERE kind='registrations' AND data->>'username'=$1
       AND data->>'used' IS DISTINCT FROM 'true' AND data->'expires' > to_jsonb($2::bigint)
       AND jsonb_typeof(data->'expires')='number'
     LIMIT 1`,
    [username, Date.now()],
  );
  if (existing.rowCount)
    throw new BadRequestException("该账号名不可用，请更换");
}
function countPasswordAttempt(key: string) {
  const previous = attempts.get(key);
  const now = Date.now();
  const recent = previous && now - previous.at < 60000 ? previous : undefined;
  if (recent && recent.n >= 20)
    throw new HttpException(
      "尝试过多，一分钟后重试 / Too many attempts. Retry in one minute",
      429,
    );
  attempts.set(key, { n: (recent?.n ?? 0) + 1, at: recent?.at ?? now });
}
@Controller("api/v1")
class Api {
  @Get("health") async health() {
    await pool.query("SELECT 1");
    return {
      ok: true,
      mode: operating ? "operations" : "local",
      database: "PostgreSQL",
      referenceDate,
    };
  }
  @Post("login") async signIn(
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const key = "login:" + (req.ip || "local");
    countPasswordAttempt(key);
    const v = z
      .object({
        username: z.string().min(1).max(80),
        password: z.string().min(1).max(200),
        rememberMe: z.boolean().optional(),
      })
      .parse(body);
    const result = await login(v.username, v.password, v.rememberMe);
    attempts.delete(key);
    res.cookie("vesta_session", result.token, {
      httpOnly: true,
      sameSite: "strict",
      secure: new URL(siteOrigin).protocol === "https:",
      path: "/",
      maxAge:
        v.rememberMe === false ? undefined : result.lifetimeSeconds * 1000,
    });
    return res.json(result.user);
  }
  @Get("me") me(@Req() req: Request) {
    return authenticate(req.cookies.vesta_session);
  }
  @Post("register") async register(@Body() body: unknown, @Req() req: Request) {
    const key = "register:" + req.ip;
    const last = attempts.get(key);
    if (last && Date.now() - last.at < 60000 && last.n >= 10)
      throw new HttpException(
        "注册尝试过多，请一分钟后重试 / Too many registration attempts. Retry in one minute",
        429,
      );
    attempts.set(key, {
      n: last && Date.now() - last.at < 60000 ? last.n + 1 : 1,
      at: last && Date.now() - last.at < 60000 ? last.at : Date.now(),
    });
    const v = z
      .object({
        username: newUsername,
        password: z.string().min(10).max(128),
        name: z.string().trim().min(1).max(80),
        company: z.string().trim().min(1).max(120),
        email: z
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        invite: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
      })
      .strict()
      .parse(body);
    return transaction(async (db) => {
      await requireAvailableUsername(db.client, v.username);
      const now = Date.now();
      const invitation = v.invite
        ? await db.get("invites", digest(v.invite))
        : undefined;
      if (
        v.invite &&
        (!invitation ||
          invitation.used ||
          invitation.expires <= now ||
          invitation.email !== v.email)
      )
        throw new BadRequestException("邀请无效 / Invalid invitation");
      const token = randomBytes(32).toString("hex");
      await db.put("registrations", {
        id: digest(token),
        username: v.username,
        name: v.name,
        company: v.company,
        email: v.email,
        password: hashPassword(v.password),
        invitation: invitation?.id,
        expires: now + 86400000,
        used: false,
      });
      await enqueueMail(
        db,
        v.username,
        v.email,
        "验证账号 / Verify your Vesta account",
        siteOrigin + "/?verify=" + token,
        true,
      );
      return { message: "请查看验证邮件 / Check your verification email" };
    });
  }
  @Post("invites") async invite(@Req() req: Request, @Body() b: unknown) {
    const u = await this.writeUser(req);
    allow(u, ["owner", "sales", "manager"]);
    const v = z
      .object({
        customer: z.string(),
        email: z.email().transform((v) => v.toLowerCase()),
      })
      .parse(b);
    return transaction(async (db) => {
      if (!(await canCustomer(db, u, v.customer)))
        throw new ForbiddenException();
      const token = randomBytes(32).toString("hex");
      await db.put("invites", {
        id: digest(token),
        ...v,
        used: false,
        expires: Date.now() + 2 * 86400000,
        actor: u.id,
      });
      await enqueueMail(
        db,
        v.email,
        v.email,
        "客户门户邀请 / Customer portal invitation",
        siteOrigin + "/?auth=register&invite=" + token,
        true,
      );
      await db.audit(u.id, "customer-invite", v.customer);
      return { ok: true };
    });
  }
  @Post("register/verify") async verify(@Body() b: unknown) {
    const token = z
      .object({ token: z.string().regex(/^[a-f0-9]{64}$/) })
      .parse(b).token;
    return transaction(async (db) => {
      const r = await db.get("registrations", digest(token));
      if (!r || r.used || r.expires <= Date.now())
        throw new BadRequestException(
          "链接已过期或已使用 / Invalid or expired link",
        );
      const invitation = r.invitation
        ? await db.get("invites", r.invitation)
        : undefined;
      if (
        r.invitation &&
        (!invitation ||
          invitation.used ||
          invitation.expires <= Date.now() ||
          invitation.email !== r.email)
      )
        throw new BadRequestException("邀请无效 / Invalid invitation");
      const id = uid("U"),
        customer = invitation?.customer || uid("C"),
        at = new Date().toISOString();
      if (!invitation) {
        const owner = (
          await db.client.query(
            "SELECT id FROM users WHERE active AND role IN ('sales','manager','owner') ORDER BY CASE role WHEN 'sales' THEN 0 ELSE 1 END,id LIMIT 1",
          )
        ).rows[0];
        if (!owner)
          throw new BadRequestException("缺少负责人 / No account owner");
        const duplicate = (await db.all("customers")).some(
          (c) => c.name.trim().toLowerCase() === r.company.trim().toLowerCase(),
        );
        await db.put("customers", {
          id: customer,
          name: r.company,
          en: r.company,
          contact: r.name,
          email: r.email,
          currency: "CNY",
          country: "",
          address: "",
          owner: owner.id,
          since: at.slice(0, 10),
          lastFollow: at,
          createdAt: at,
          tags: duplicate ? ["重名待核对"] : [],
        });
      } else await db.put("invites", { ...invitation, used: true });
      const created = await db.client.query(
        "INSERT INTO users(id,username,name,role,customer,email,password) VALUES($1,$2,$3,'customer',$4,$5,$6) ON CONFLICT (username) DO NOTHING",
        [id, r.username, r.name, customer, r.email, r.password],
      );
      if (!created.rowCount)
        throw new BadRequestException("该账号名不可用，请更换");
      await db.put("registrations", { ...r, password: undefined, used: true });
      await db.audit(id, "verified-registration", customer);
      return {
        message: "邮箱验证成功，请登录 / Email verified. Please sign in.",
      };
    });
  }
  @Post("logout") async logout(@Req() req: Request, @Res() res: Response) {
    await this.writeUser(req);
    await pool.query("DELETE FROM sessions WHERE token=$1", [
      digest(req.cookies.vesta_session),
    ]);
    res.clearCookie("vesta_session", { path: "/" });
    return res.json({ ok: true });
  }
  async writeUser(req: Request, client?: PoolClient) {
    const u = await authenticate(req.cookies.vesta_session, client);
    if (req.headers["x-csrf-token"] !== u.csrf)
      throw new ForbiddenException("CSRF token required");
    return u;
  }
  @Get("data/:kind") async data(
    @Param("kind") kind: string,
    @Req() req: Request,
  ) {
    return listData(await authenticate(req.cookies.vesta_session), kind);
  }
  @Get("portal-catalogue") async catalogue(@Req() req: Request) {
    allow(await authenticate(req.cookies.vesta_session), [
      "owner",
      "manager",
      "sales",
    ]);
    return read((db) => customerCatalogue(db));
  }
  @Get("reference-rate") async referenceRate(@Req() req: Request) {
    await authenticate(req.cookies.vesta_session);
    return read(referenceRate);
  }
  @Get("detail/:kind/:id") async detail(
    @Param("kind") kind: string,
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    return detailView(await authenticate(req.cookies.vesta_session), kind, id);
  }
  @Get("search") async search(@Query("q") q: string, @Req() req: Request) {
    return searchView(await authenticate(req.cookies.vesta_session), q || "");
  }
  @Get("trade/:kind/:id/file") async tradeDownload(
    @Param("kind") kind: string,
    @Param("id") id: string,
    @Query("fileId") fileId: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    const { privateFile, financialKinds } = await import("./trade-finance");
    if (kind === "tasks") {
      const { taskFile } = await import("./tasks");
      const file = await read((db) => taskFile(db, u, id, fileId));
      res.setHeader("Cache-Control", "no-store");
      res
        .attachment(file.name || "task.pdf")
        .type("application/pdf")
        .send(Buffer.from(file.content, "base64"));
      return;
    }
    if (!financialKinds.includes(kind)) throw new ForbiddenException();
    const file = await read((db) =>
      privateFile(db, u, kind, id, undefined, fileId),
    );
    res.setHeader("Cache-Control", "no-store");
    res
      .attachment(file.name || "attachment.pdf")
      .type("application/pdf")
      .send(Buffer.from(file.content, "base64"));
  }
  @Get("quotes/:id/pricing/:product") async internalPricing(
    @Param("id") id: string,
    @Param("product") product: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    allow(u, ["owner"]);
    const q = (await listData(u, "quotes")).find((r) => r.id === id);
    if (
      product === "workbook" &&
      q &&
      Object.keys(q.containerPricing || {}).length
    ) {
      const { quoteCostWorkbook } = await import("./container-excel");
      return res
        .attachment("Internal-Quotation.xlsx")
        .send(await quoteCostWorkbook(q));
    }
    const saved = q?.containerPricing?.[product];
    if (!saved?.price || !q) throw new BadRequestException("未保存此行核价");
    const { exportQuoteExcel } = await import("./container-excel");
    res.attachment("Internal-Pricing.xlsx").send(
      await exportQuoteExcel(
        {
          reference: q.id,
          customer: q.customerSnapshot.name,
          validThrough: q.valid,
          terms: q.terms,
        },
        saved.settings,
        saved.margin,
        [saved],
      ),
    );
  }
  @Get("quotes/:id/items.csv") async quoteItems(
    @Param("id") id: string,
    @Query("lang") lang: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session),
      q = (await listData(u, "quotes")).find((q) => q.id === id);
    if (!q || !["approved", "accepted"].includes(q.status))
      throw new ForbiddenException();
    const rows = [
      lang === "en"
        ? [
            "SKU",
            "Product",
            "Specifications",
            "Quantity",
            "Unit price",
            "Amount",
            "Currency",
          ]
        : ["SKU", "商品", "规格", "数量", "单价", "金额", "币种"],
      ...q.items
        .map(productCopy)
        .map((i: any) => [
          i.sku,
          lang === "en" ? i.en || i.name : i.name,
          lang === "en" ? i.specEn || i.spec : i.spec,
          i.qty,
          i.price,
          Number((i.qty * i.price).toFixed(2)),
          q.currency,
        ]),
    ];
    const cell = (v: any) =>
      '"' +
      String(v ?? "")
        .replace(/^[\s]*[=+@-]/, (m) => "'" + m)
        .replaceAll('"', '""') +
      '"';
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="' + id + '-items.csv"',
    );
    res.send("\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n"));
  }
  @Post("reference/reset") async resetReference(@Req() req: Request) {
    const u = await this.writeUser(req);
    allow(u, ["owner"]);
    if (!referenceDate) throw new ForbiddenException();
    await promisify(execFile)(
      process.execPath,
      ["scripts/reference-data.mjs", "--reset"],
      { cwd: process.cwd(), env: process.env, windowsHide: true },
    );
    return { ok: true };
  }
  @Post("actions/:name") async act(
    @Param("name") name: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const u = await this.writeUser(req);
    if (name === "scan") {
      allow(u, ["owner", "manager"]);
      return scanReminders();
    }
    return action(u, name, body);
  }
  @Get("users") async users(@Req() req: Request) {
    const u = await authenticate(req.cookies.vesta_session);
    allow(u, ["owner"]);
    return (
      await pool.query(
        "SELECT id,username,name,role,customer,active,team FROM users ORDER BY username",
      )
    ).rows;
  }
  @Get("templates/:kind") async template(
    @Param("kind") kind: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    allow(u, ["owner", "manager", "sales"]);
    if (!templates[kind]) throw new BadRequestException("模板不存在");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${kind}-template.csv"`,
    );
    res.send("\uFEFF" + templates[kind]);
  }
  @Post("imports/:kind/preview") async importPreview(
    @Param("kind") kind: string,
    @Body() b: any,
    @Req() req: Request,
  ) {
    return previewImport(
      await this.writeUser(req),
      kind,
      z
        .string()
        .max(1024 * 1024)
        .parse(b.content),
    );
  }
  @Post("imports/:id/commit") async importCommit(
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    return commitImport(await this.writeUser(req), id);
  }
  @Post("users") async createUser(@Body() b: unknown, @Req() req: Request) {
    const u = await this.writeUser(req);
    allow(u, ["owner"]);
    const v = z
      .object({
        username: newUsername,
        name: z.string().min(1).max(80),
        role: z.enum(["owner", "manager", "sales", "customer"]),
        customer: z.string().optional(),
        email: z.email().optional(),
        team: z.string().trim().min(1).max(80).default("default"),
        password: z.string().min(10).max(128),
      })
      .parse(b);
    if (operating && v.role === "customer")
      throw new BadRequestException(
        "请从客户档案发出邮箱邀请 / Invite this company contact",
      );
    if (operating && !v.email)
      throw new BadRequestException("请输入账号邮箱 / Account email required");
    return transaction(async (db) => {
      if (
        v.role === "customer" &&
        (!v.customer || !(await db.get("customers", v.customer)))
      )
        throw new BadRequestException("请选择已存在的客户公司");
      await requireAvailableUsername(db.client, v.username);
      const id = uid("U");
      const created = await db.client.query(
        "INSERT INTO users(id,username,name,role,customer,password,team,email) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (username) DO NOTHING",
        [
          id,
          v.username,
          v.name,
          v.role,
          v.role === "customer" ? v.customer : null,
          hashPassword(v.password),
          v.team,
          v.email,
        ],
      );
      if (!created.rowCount)
        throw new BadRequestException("该账号名不可用，请更换");
      await enqueueMail(
        db,
        v.username,
        v.email,
        "账号已创建 / Vesta account created",
        "请向管理人员领取初始登录信息 / Contact your administrator for initial access.",
      );
      await db.audit(u.id, "user-create", id);
      return { id, username: v.username };
    });
  }
  @Get("customer-directory") async customerDirectory(@Req() req: Request) {
    const u = await authenticate(req.cookies.vesta_session);
    allow(u, ["owner"]);
    return read(async (db) =>
      (await db.all("customers")).map((c) => ({ id: c.id, name: c.name })),
    );
  }
  @Get("sales-report.xlsx") async report(
    @Query("sales") sales: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    const { salesWorkbook } = await import("./commissions");
    const bytes = await transaction((db) =>
      salesWorkbook(db, u, (sales || "").split(",").filter(Boolean)),
    );
    res.attachment("Sales-Report.xlsx").send(bytes);
  }
  @Get("trade/workspace") async tradeWorkspace(
    @Req() req: Request,
    @Query("section") section?: string,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    const { rights, financeRows } = await import("./trade-finance");
    const { tasks } = await import("./tasks"),
      { commissionRows, commissionRates, commissionPeople } =
        await import("./commissions");
    return read(async (db) => {
      const access = await rights(db, u);
      if (
        section &&
        ![
          "settings",
          "customers",
          "tasks",
          "task-entry",
          "finance",
          "commissions",
        ].includes(section)
      )
        throw new BadRequestException("Unknown workspace section");
      const includes = (name: string) => !section || section === name;
      const data: Record<string, unknown[]> = { tradeAccess: [access] };
      if (section !== "settings" && section !== "commissions") {
        const staff = await db.client.query(
          "SELECT id,name FROM users WHERE active AND role<>'customer' AND ($1 OR team=$2 OR id=$3) ORDER BY name",
          [
            u.role === "owner" ||
              (access.finance &&
                !["tasks", "task-entry", "customers"].includes(section || "")),
            u.team,
            u.id,
          ],
        );
        data.tradeStaff = staff.rows;
      }
      if (includes("customers") || section === "tasks")
        data.tasks = await tasks(db, u);
      if (includes("commissions")) {
        const rows = await commissionRows(db, u);
        const people = await commissionPeople(db, u, rows);
        data.commissionSummary = rows;
        data.commissionPeople = people;
        if (section === "commissions") {
          data.tradeStaff = people.map(({ id, name }) => ({ id, name }));
        }
        data.commissionRates = [await commissionRates(db)];
      }
      if (includes("settings") && u.role === "owner")
        data.tradeGrants = await db.all("tradeGrants");
      if (includes("finance"))
        for (const kind of access.finance
          ? ["bills", "remittances", "freights", "freightPayments"]
          : access.freight
            ? ["freights", "freightPayments"]
            : [])
          data[kind] = await financeRows(db, u, kind);
      return data;
    });
  }
  @Get("sales-directory") async salesDirectory(@Req() req: Request) {
    const u = await authenticate(req.cookies.vesta_session);
    allow(u, ["owner", "manager", "sales"]);
    return (
      await pool.query(
        "SELECT id,name FROM users WHERE active=true AND role IN ('owner','manager','sales') AND ($1 <> 'sales' OR id=$2) AND ($1 <> 'manager' OR team=$3) ORDER BY name",
        [u.role, u.id, u.team],
      )
    ).rows;
  }
  @Post("password/change") async changePassword(
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return transaction(async (db) => {
      const user = await this.writeUser(req, db.client);
      const values = z
        .object({
          currentPassword: z.string().min(1).max(200),
          ...passwordFields,
        })
        .parse(b);
      verifyConfirmation(values);
      const { currentPassword, newPassword } = values;
      const key = "change-password:" + user.id;
      countPasswordAttempt(key);
      const { rows } = await db.client.query(
        "SELECT password FROM users WHERE id=$1",
        [user.id],
      );
      if (!verifyPassword(currentPassword, rows[0].password))
        throw new BadRequestException("当前密码不正确");
      attempts.delete(key);
      if (newPassword === currentPassword)
        throw new BadRequestException("新密码与当前密码相同");
      await replacePassword(
        db,
        user.id,
        newPassword,
        digest(req.cookies.vesta_session),
      );
      await db.audit(user.id, "password-change", user.id);
      return { ok: true };
    });
  }
  @Post("password/request") async requestReset(
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    const v = z.object({ username: z.string().trim().min(1).max(80) }).parse(b);
    const key = "reset:" + req.ip;
    const last = attempts.get(key);
    if (last && Date.now() - last.at < 60000)
      throw new HttpException("一分钟后再试 / Retry in one minute", 429);
    attempts.set(key, { n: 1, at: Date.now() });
    await transaction(async (db) => {
      const user = (
        await db.client.query(
          "SELECT id,email FROM users WHERE username=$1 AND active=true",
          [v.username],
        )
      ).rows[0];
      if (!user) return;
      const token = randomBytes(32).toString("hex");
      await db.put("resets", {
        id: digest(token),
        user: user.id,
        expires: Date.now() + 15 * 60 * 1000,
        used: false,
      });
      await enqueueMail(
        db,
        v.username,
        user.email,
        "密码恢复 / Reset password (15 min)",
        siteOrigin + "/?reset=" + token,
        true,
      );
    });
    return {
      message:
        "如账号有效，将生成恢复邮件 / Check your email for the recovery link.",
    };
  }
  @Post("password/reset") async resetPassword(@Body() b: unknown) {
    const v = z
      .object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        password: z.string().min(10).max(128),
      })
      .parse(b);
    return transaction(async (db) => {
      const r = await db.get("resets", digest(v.token));
      if (!r || r.used || r.expires < Date.now())
        throw new BadRequestException(
          "恢复链接无效或已过期 / Invalid or expired recovery link",
        );
      if (
        !(
          await db.client.query(
            "SELECT id FROM users WHERE id=$1 AND active=true",
            [r.user],
          )
        ).rowCount
      )
        throw new BadRequestException(
          "恢复链接无效或已过期 / Invalid or expired recovery link",
        );
      await replacePassword(db, r.user, v.password);
      await db.audit(r.user, "password-reset", r.user);
      return { ok: true };
    });
  }
  @Post("users/:id/reset-password") async resetMemberPassword(
    @Param("id") id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return transaction(async (db) => {
      const actor = await this.writeUser(req, db.client);
      allow(actor, ["owner"]);
      if (actor.id === id)
        throw new BadRequestException("请从个人账号菜单修改自己的密码");
      const values = z.object(passwordFields).parse(b);
      verifyConfirmation(values);
      const member = await db.client.query("SELECT id FROM users WHERE id=$1", [
        id,
      ]);
      if (!member.rowCount) throw new BadRequestException("账号不存在");
      await replacePassword(db, id, values.newPassword);
      await db.audit(actor.id, "admin-password-reset", id);
      return { ok: true };
    });
  }
  @Post("users/:id/active") async active(
    @Param("id") id: string,
    @Body() b: any,
    @Req() req: Request,
  ) {
    const u = await this.writeUser(req);
    allow(u, ["owner"]);
    const active = z.boolean().parse(b.active);
    if (id === u.id) throw new BadRequestException("不能停用当前账号");
    return transaction(async (db) => {
      const r = await db.client.query(
        "UPDATE users SET active=$1 WHERE id=$2 RETURNING id,active",
        [active, id],
      );
      if (!r.rowCount) throw new BadRequestException("账号不存在");
      await db.client.query("DELETE FROM sessions WHERE user_id=$1", [id]);
      await db.audit(u.id, "user-active", id);
      return r.rows[0];
    });
  }
  @Get("quotes/:id/document.pdf") async quotation(
    @Param("id") id: string,
    @Query("lang") lang: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    const q = (await listData(u, "quotes")).find((q) => q.id === id);
    if (!q || !["approved", "accepted"].includes(q.status))
      throw new ForbiddenException();
    res
      .attachment("quotation-" + id + ".pdf")
      .send(await quotationPdf(q, lang === "en"));
  }
  @Post("products/:id/photo") async photo(
    @Param("id") id: string,
    @Req() req: Request,
    @Body() b: any,
  ) {
    const u = await this.writeUser(req);
    const result = await action(u, "product-photo", {
      id,
      photoContent: b.content,
    });
    return { id, photo: result.photo };
  }
  @Get("products/:id/photo") async readPhoto(
    @Param("id") id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    return this.sendProductPhoto(
      id,
      res,
      (p) => u.role !== "customer" || listedInCatalogue(p, u.customer),
    );
  }
  @Get("portal-catalogue/:id/photo") async cataloguePhoto(
    @Param("id") id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    allow(await authenticate(req.cookies.vesta_session), [
      "owner",
      "manager",
      "sales",
    ]);
    return this.sendProductPhoto(id, res, listedInCatalogue);
  }
  private async sendProductPhoto(
    id: string,
    res: Response,
    visible: (product: RecordData) => boolean,
  ) {
    const p = await read((db) => db.get("products", id));
    if (!p?.photo || !/^IMG-[a-z0-9-]+\.webp$/.test(p.photo) || !visible(p))
      throw new ForbiddenException();
    res
      .type("webp")
      .send(
        await readFile(
          resolve(process.env.UPLOAD_DIR || ".local/uploads", p.photo),
        ),
      );
  }
  @Post("contracts") async upload(@Req() req: Request, @Body() body: unknown) {
    const u = await this.writeUser(req);
    allow(u, ["owner", "manager", "sales"]);
    const v = z
      .object({
        order: z.string(),
        contract: z.string().optional(),
        name: z.string().min(1).max(100),
        content: z.string().max(7 * 1024 * 1024),
        status: z.enum(["draft", "signed"]).default("draft"),
        signedAt: z.string().optional(),
      })
      .parse(body);
    const buffer = Buffer.from(v.content, "base64");
    if (
      buffer.length > 5 * 1024 * 1024 ||
      buffer.length < 5 ||
      buffer.subarray(0, 5).toString() !== "%PDF-"
    )
      throw new BadRequestException("仅接收 5MB 内 PDF 文件");
    let pages: number;
    try {
      const pdf = await PDFDocument.load(buffer, {
        throwOnInvalidObject: true,
      });
      pages = pdf.getPageCount();
      if (pages < 1 || pages > 500) throw Error();
    } catch {
      throw new BadRequestException("无效、加密或超过500页的 PDF");
    }
    const signature =
      v.status === "signed"
        ? signatureFields(v.signedAt, u)
        : { status: "draft" };
    return transaction(async (db) => {
      const o = await db.get("orders", v.order);
      if (!o || !(await canCustomer(db, u, o.customer)))
        throw new ForbiddenException();
      const archive = v.contract
        ? await db.get("contracts", v.contract)
        : undefined;
      if (
        v.contract &&
        (!archive ||
          archive.order !== o.id ||
          archive.status === "signed" ||
          archive.bytes)
      )
        throw new BadRequestException("请为已上传或已签署合同创建新版本");
      const id = archive?.id || uid("CT");
      await mkdir(resolve(process.env.UPLOAD_DIR || ".local/uploads"), {
        recursive: true,
      });
      const storageFile = uid("CT") + ".pdf";
      await writeFile(
        resolve(process.env.UPLOAD_DIR || ".local/uploads", storageFile),
        buffer,
        {
          flag: "wx",
        },
      );
      const c = await db.put("contracts", {
        ...archive,
        id,
        group: archive?.group || id,
        order: o.id,
        customer: o.customer,
        name: archive?.name || v.name,
        fileName: v.name,
        storageFile,
        ...signature,
        pages,
        bytes: buffer.length,
        version: archive?.version || 1,
        amount: archive?.amount || o.total,
        currency: o.currency,
        at: new Date().toISOString(),
      });
      await notifyCompany(
        db,
        o.customer,
        "contracts",
        id,
        "contract-upload",
        "合同可下载 / Contract available",
      );
      await db.audit(u.id, "contract-upload", id);
      return c;
    });
  }
  @Get("contracts/:id/download") async download(
    @Param("id") id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    allow(u, ["owner", "manager", "sales", "customer"]);
    const c = await read((db) => db.get("contracts", id));
    if (
      !c ||
      !c.bytes ||
      !/^CT-[a-z0-9-]+\.pdf$/.test(c.storageFile || id + ".pdf") ||
      !(await read((db) => canCustomer(db, u, c.customer)))
    )
      throw new ForbiddenException();
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${id}.pdf"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(
      await readFile(
        resolve(
          process.env.UPLOAD_DIR || ".local/uploads",
          c.storageFile || id + ".pdf",
        ),
      ),
    );
  }
  @Get("export/:kind") async exportData(
    @Param("kind") kind: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const u = await authenticate(req.cookies.vesta_session);
    allow(u, ["owner", "manager", "sales"]);
    if (
      ![
        "customers",
        "products",
        "orders",
        "quotes",
        "freights",
        "bills",
        "remittances",
        "freightPayments",
      ].includes(kind)
    )
      throw new BadRequestException();
    const rows = await listData(u, kind);
    const q = typeof req.query.q === "string" ? req.query.q.toLowerCase() : "";
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const financial = [
      "freights",
      "bills",
      "remittances",
      "freightPayments",
    ].includes(kind);
    const selected = financial
      ? rows.filter((r) => {
          if (kind === "freights") {
            const { forwarder, approval } = req.query;
            const approvalState = r.approvedBy ? "approved" : "pending";
            if (
              (forwarder && r.forwarder !== forwarder) ||
              (approval && approval !== approvalState)
            )
              return false;
          }
          const paidState =
            r.paid === undefined
              ? ""
              : r.paid >= r.amount
                ? "已付"
                : r.paid
                  ? "部分付款"
                  : "未付";
          return (
            (!req.query.company || r.company === req.query.company) &&
            (!req.query.currency || r.currency === req.query.currency) &&
            (!status ||
              (kind === "remittances"
                ? remittanceStatus(r.amount, r.unallocated)
                : paidState) === status) &&
            JSON.stringify(r).toLowerCase().includes(q)
          );
        })
      : rows;
    const allocationLabels = new Map<string, string>();
    if (kind === "remittances" || kind === "freightPayments") {
      const linked = await listData(
        u,
        kind === "remittances" ? "bills" : "freights",
      );
      for (const doc of linked)
        allocationLabels.set(
          doc.id,
          (kind === "remittances" ? doc.invoice : doc.workNo) || doc.id,
        );
    }
    const csv = businessExport(kind, selected, allocationLabels);
    await transaction((db) => db.audit(u.id, "export", kind));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${kind}.csv"`);
    res.send(csv);
  }
}
@Module({ controllers: [Api] })
class AppModule {}
async function main() {
  if (operating) {
    const origin = new URL(siteOrigin);
    if (
      !process.env.DATABASE_URL ||
      !process.env.UPLOAD_DIR ||
      !process.env.BACKUP_DIR ||
      origin.origin !== siteOrigin ||
      !process.env.SITE_ORIGIN ||
      !["http:", "https:"].includes(origin.protocol)
    )
      throw Error(
        "Configure SITE_ORIGIN, DATABASE_URL, UPLOAD_DIR and BACKUP_DIR",
      );
    if (origin.protocol !== "https:" && origin.hostname !== "127.0.0.1")
      throw Error("HTTPS required for named hosts");
    if (process.env.VESTA_DEMO_SEED === "true" || referenceDate)
      throw Error("Demo configuration in operations mode");
    if (
      !process.env.SMTP_URL ||
      !process.env.MAIL_FROM ||
      !["smtp:", "smtps:"].includes(new URL(process.env.SMTP_URL).protocol) ||
      !z.email().safeParse(process.env.MAIL_FROM).success
    )
      throw Error("Configure SMTP_URL and MAIL_FROM");
    if (process.env.FX_AUTO === "false")
      throw Error("Enable automatic FX in operations mode");
  }
  await migrate();
  if (process.env.VESTA_DEMO_SEED === "true") await seed();
  const installation = await read((db) => db.get("settings", "installation"));
  if (installation?.mode === "operations" && !operating)
    throw Error("Set VESTA_MODE=operations for this database");
  if (operating && installation?.mode !== "operations")
    throw Error("Initialize an empty operating database with pnpm ops init");
  const app = await NestFactory.create(AppModule, {
    httpsOptions: localHttps ? { pfx: await readFile(localHttps) } : undefined,
    logger: ["error", "warn", "log"],
    bodyParser: false,
  });
  // Only the same-host reverse proxy may supply the client address. Its config
  // must replace X-Forwarded-For rather than append untrusted incoming values.
  if (process.env.TRUST_LOOPBACK_PROXY === "true")
    app.getHttpAdapter().getInstance().set("trust proxy", "loopback");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
        },
      },
    }),
  );
  app.use(json({ limit: "8mb" }));
  app.use(cookieParser());
  const origins =
    localHttps || operating
      ? [siteOrigin]
      : (
          process.env.APP_ORIGINS ||
          "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:3100,http://localhost:3100"
        ).split(",");
  app.use((req: Request, res: Response, next: () => void) => {
    res.setHeader("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin &&
      !origins.includes(req.headers.origin)
    ) {
      res.status(403).json({ message: "Origin rejected" });
      return;
    }
    next();
  });
  app.use(express.static(resolve("dist/web")));
  app.useGlobalFilters(new Errors());
  await app.listen(port, "127.0.0.1");
  console.log(`Vesta local: ${siteOrigin}`);
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      if (operating) await dailyBackup();
      await scanReminders();

      await scheduledFx();
    } catch (e) {
      console.error("background", e);
    } finally {
      busy = false;
    }
  };
  let sending = false;
  const mailTimer = setInterval(async () => {
    if (sending) return;
    sending = true;
    try {
      await deliverMail();
    } catch (e) {
      console.error("mail worker", e);
    } finally {
      sending = false;
    }
  }, 2000);
  mailTimer.unref();
  void tick();
  const timer = setInterval(() => void tick(), 60000);
  timer.unref();
  const close = async () => {
    clearInterval(timer);
    clearInterval(mailTimer);
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
