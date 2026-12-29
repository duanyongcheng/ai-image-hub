import { useEffect, useState } from "react";
import {
  DEFAULT_MODELS,
  type AdminOverviewResponse,
  type AdminUserDto,
  type PlatformSettingsAdminDto,
  type RedeemCodeAdminDto,
  type ChannelAuthMode,
  type ChannelKind,
  type ChannelProbeResponse,
  type SystemChannelAdminDto,
} from "@prismforge/shared";
import { api } from "../lib/api";
import { messageOf, useAction } from "../lib/hooks";
import { useWorkspace, date, fmt } from "../lib/workspace";
import { toast, copy } from "../components/Toast";
import { Confirm, Modal } from "../components/Modal";
import {
  Code,
  Field,
  Heading,
  Loading,
  Segment,
  Table,
  Toggle,
} from "../components/UI";

type Tab = "channels" | "users" | "storage" | "logs";
type ChannelForm = SystemChannelAdminDto & { apiKey?: string };
const bytes = (value: number) =>
  value < 1024 * 1024
    ? Math.round(value / 1024) + " KB"
    : value < 1024 * 1024 * 1024
      ? (value / 1024 / 1024).toFixed(1) + " MB"
      : (value / 1024 / 1024 / 1024).toFixed(1) + " GB";
export function AdminView({ tab }: { tab: string }) {
  const selected = (
    ["channels", "users", "storage", "logs"].includes(tab) ? tab : "channels"
  ) as Tab;
  const [overview, setOverview] = useState<AdminOverviewResponse>();
  const reload = () =>
    api<AdminOverviewResponse>("/admin/overview")
      .then(setOverview)
      .catch((error) => toast(messageOf(error), true));
  useEffect(() => {
    void reload();
  }, []);
  if (!overview) return <Loading error="" reload={reload} />;
  if (selected === "users") return <Users overview={overview} />;
  if (selected === "storage") return <Storage overview={overview} />;
  if (selected === "logs") return <Logs settings={overview.settings} />;
  return <Channels overview={overview} reload={reload} />;
}
function Channels({
  overview,
  reload,
}: {
  overview: AdminOverviewResponse;
  reload: () => void;
}) {
  const w = useWorkspace();
  const [channel, setChannel] = useState<SystemChannelAdminDto>();
  const [pricing, setPricing] = useState(overview.pricing);
  const [remove, setRemove] = useState<SystemChannelAdminDto>();
  const [probingId, setProbingId] = useState("");
  const { busy: savingChannel, run: runSaveChannel } = useAction();
  const { busy: savingPricing, run: runSavePricing } = useAction();
  const edit: ChannelForm = channel
    ? { ...channel, apiKey: "" }
    : {
        id: "",
        name: "",
        family: "gemini",
        kind: "google",
        baseUrl: "https://generativelanguage.googleapis.com",
        maskedKey: "",
        hasKey: false,
        isDemo: false,
        authMode: "api_key",
        vertexProject: "",
        vertexLocation: "global",
        enabled: true,
        models: DEFAULT_MODELS.filter((item) => item.family === "gemini").map(
          (item) => item.id,
        ),
        latencyMs: null,
        lastTestedAt: null,
        apiKey: "",
      };
  const [form, setForm] = useState<ChannelForm>(edit);
  useEffect(() => {
    setForm(channel ? { ...channel, apiKey: "" } : { ...edit, isDemo: false, kind: "google", authMode: "api_key", baseUrl: "https://generativelanguage.googleapis.com", vertexProject: "", vertexLocation: "global" });
  }, [channel]);
  async function saveChannel() {
    const payload = {
      name: form.name,
      family: form.family,
      kind: form.kind,
      baseUrl: form.isDemo ? "demo://local" : form.baseUrl,
      apiKey: form.apiKey,
      authMode: form.authMode,
      vertexProject: form.vertexProject,
      vertexLocation: form.vertexLocation,
      models: form.models,
      enabled: form.enabled,
      isDemo: form.isDemo,
    };
    const result = await api<{ channel: SystemChannelAdminDto }>(
      form.id
        ? "/admin/system-channels/" + form.id
        : "/admin/system-channels",
      form.id ? "PATCH" : "POST",
      payload,
    );
    if (result.channel) toast("系统渠道已保存");
    setChannel(undefined);
    reload();
    w.refreshCatalog();
  }
  async function removeChannel() {
    if (!remove) return;
    await api("/admin/system-channels/" + remove.id, "DELETE");
    setRemove(undefined);
    reload();
    w.refreshCatalog();
    toast("系统渠道已删除");
  }
  async function savePricing() {
    await api("/admin/pricing", "PUT", { pricing });
    reload();
    w.refreshCatalog();
    toast("定价已保存");
  }
  return (
    <>
      <Heading title="系统渠道与定价" hint="系统渠道、模型价格与平台概览。" />
      <section className="admin-stats">
        <div className="item">
          <b>系统渠道</b>
          <strong>
            {overview.metrics.onlineChannels} / {overview.metrics.totalChannels}
          </strong>
        </div>
        <div className="item">
          <b>注册用户</b>
          <strong>{fmt(overview.metrics.totalUsers)}</strong>
        </div>
        <div className="item">
          <b>作品与存储</b>
          <strong>
            {fmt(overview.metrics.totalAssets)} 件 ·{" "}
            {bytes(overview.metrics.storageBytes)}
          </strong>
        </div>
        <div className="item">
          <b>积分流通</b>
          <strong>
            {fmt(overview.metrics.totalCreditsCirculating)}{" "}
            <small>今日消耗 {fmt(overview.metrics.todayCreditsUsed)}</small>
          </strong>
        </div>
      </section>
      <section className="block">
        <div className="sec-head">
          <h3>系统公共渠道</h3>
          <button
            className="btn primary sm"
            onClick={() => setChannel({ ...edit, id: "" })}
          >
            新增系统渠道
          </button>
        </div>
        <Table headers={["名称", "系列", "类型", "地址", "状态", "操作"]}>
          {overview.systemChannels.map((item) => (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td>{item.family}</td>
              <td>{item.kind}</td>
              <td className="mono">
                {item.isDemo ? "demo://local" : item.baseUrl}
              </td>
              <td>
                {item.enabled ? (item.isDemo ? "演示沙箱" : "启用") : "已停用"}
              </td>
              <td>
                <button
                  className="btn ghost sm"
                  disabled={probingId === item.id}
                  onClick={() => {
                    if (probingId === item.id) return;
                    setProbingId(item.id);
                    api<ChannelProbeResponse>("/admin/system-channels/" + item.id + "/probe", "POST")
                      .then((result) => {
                        toast(result.ok ? result.message + " · " + result.latencyMs + " ms" : "连接失败：" + result.message, !result.ok);
                        reload();
                      })
                      .catch((error) => toast(messageOf(error), true))
                      .finally(() =>
                        setProbingId((current) =>
                          current === item.id ? "" : current,
                        ),
                      );
                  }}
                >
                  {probingId === item.id ? "测试中…" : "测试连接"}
                </button>
                <button
                  className="btn ghost sm"
                  onClick={() => setChannel(item)}
                >
                  编辑
                </button>
                <button
                  className="btn danger sm"
                  onClick={() => setRemove(item)}
                >
                  删除
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </section>
      <section className="block">
        <div className="sec-head">
          <h3>模型积分定价矩阵</h3>
          <button
            className="btn primary sm"
            disabled={savingPricing}
            onClick={() => runSavePricing(savePricing)}
          >
            {savingPricing ? "保存中…" : "保存定价"}
          </button>
        </div>
        <Table headers={["模型", "系列", "积分", "启用"]}>
          {pricing.map((item, index) => (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td>{item.family}</td>
              <td>
                <input
                  className="input"
                  type="number"
                  min="0"
                  value={item.price}
                  onChange={(event) =>
                    setPricing((current) =>
                      current.map((value, row) =>
                        row === index
                          ? {
                              ...value,
                              price: Math.max(0, Number(event.target.value)),
                            }
                          : value,
                      ),
                    )
                  }
                />
              </td>
              <td>
                <Toggle
                  checked={item.enabled}
                  onChange={(event) =>
                    setPricing((current) =>
                      current.map((value, row) =>
                        row === index
                          ? { ...value, enabled: event.target.checked }
                          : value,
                      ),
                    )
                  }
                />
              </td>
            </tr>
          ))}
        </Table>
      </section>
      {channel && (
        <Modal
          title={channel.id ? "编辑系统渠道" : "新增系统渠道"}
          busy={savingChannel}
          onClose={() => setChannel(undefined)}
          footer={
            <>
              <button
                className="btn ghost"
                disabled={savingChannel}
                onClick={() => setChannel(undefined)}
              >
                取消
              </button>
              <button
                className="btn primary"
                disabled={savingChannel}
                onClick={() => runSaveChannel(saveChannel)}
              >
                {savingChannel ? "保存中…" : "保存"}
              </button>
            </>
          }
        >
          <div className="form">
            <Field
              label="名称"
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              required
            />
            <label className="field">
              <span>系列</span>
              <select
                className="select"
                value={form.family}
                onChange={(event) => {
                  const nextFamily = event.target.value as "gemini" | "openai";
                  const nextKind: ChannelKind = nextFamily === "gemini" ? (form.kind === "relay" ? "relay" : form.kind === "vertex" || form.kind === "google" ? form.kind : "google") : (form.kind === "relay" ? "relay" : "openai");
                  const builtIns = ["demo://local", "https://generativelanguage.googleapis.com", "https://aiplatform.googleapis.com", "https://api.openai.com", "https://", ""];
                  const nextUrl = nextKind === "google" ? "https://generativelanguage.googleapis.com" : nextKind === "vertex" ? "https://aiplatform.googleapis.com" : nextKind === "openai" ? "https://api.openai.com" : "https://";
                  setForm({
                    ...form,
                    family: nextFamily,
                    kind: nextKind,
                    baseUrl: !form.isDemo && builtIns.includes(form.baseUrl) ? nextUrl : form.baseUrl,
                    models: DEFAULT_MODELS.filter((item) => item.family === nextFamily).map((item) => item.id),
                  });
                }}
              >
                <option value="gemini">Gemini</option>
                <option value="openai">OpenAI</option>
              </select>
            </label>
            <label className="field">
              <span>类型</span>
              <select
                className="select"
                value={form.kind}
              onChange={(event) => {
                const nextKind = event.target.value as ChannelKind;
                const builtIns = ["demo://local", "https://generativelanguage.googleapis.com", "https://aiplatform.googleapis.com", "https://api.openai.com", "https://", ""];
                const nextUrl = nextKind === "google" ? "https://generativelanguage.googleapis.com" : nextKind === "vertex" ? "https://aiplatform.googleapis.com" : nextKind === "openai" ? "https://api.openai.com" : "https://";
                setForm({ ...form, kind: nextKind, baseUrl: !form.isDemo && builtIns.includes(form.baseUrl) ? nextUrl : form.baseUrl });
              }}
              >
                {form.family === "gemini" ? <>
                  <option value="google">Google AI Studio</option>
                  <option value="vertex">Google Vertex AI</option>
                  <option value="relay">第三方中转 (Relay)</option>
                </> : <>
                  <option value="openai">OpenAI 官方</option>
                  <option value="relay">第三方中转 (Relay)</option>
                </>}
              </select>
            </label>
            <Toggle
              checked={form.isDemo}
              onChange={(event) => {
                const isDemo = event.target.checked
                const defaultUrl = form.kind === "google" ? "https://generativelanguage.googleapis.com" : form.kind === "vertex" ? "https://aiplatform.googleapis.com" : form.kind === "openai" ? "https://api.openai.com" : "https://"
                setForm({ ...form, isDemo, baseUrl: !isDemo && (!form.baseUrl || form.baseUrl === "demo://local") ? defaultUrl : form.baseUrl })
              }}
            >
              演示沙箱模式 (demo://local)
            </Toggle>
            {form.isDemo && <p className="hint">关闭演示沙箱后可配置 Base URL 与 API Key / 服务账号。</p>}
            {!form.isDemo && (
              <>
                <Field
                  label="Base URL"
                  value={form.baseUrl}
                  onChange={(event) =>
                    setForm({ ...form, baseUrl: event.target.value })
                  }
                />
                {form.kind === "vertex" && <>
                  <label className="field"><span>鉴权方式</span><select className="select" value={form.authMode} onChange={(event) => setForm({ ...form, authMode: event.target.value as ChannelAuthMode })}><option value="api_key">Vertex AI API Key</option><option value="service_account">GCP 服务账号 JSON</option></select></label>
                  <Field label="Project ID" required={form.authMode === "service_account"} placeholder={form.authMode === "api_key" ? "选填；留空走 Vertex Express Mode" : "必填"} value={form.vertexProject} onChange={(event) => setForm({ ...form, vertexProject: event.target.value })} />
                  <Field label="Location" value={form.vertexLocation} placeholder="推荐 global（Gemini 3 生图需 global），或如 us-central1" onChange={(event) => setForm({ ...form, vertexLocation: event.target.value })} />
                </>}
                {form.kind === "vertex" && form.authMode === "service_account" ? <label className="field"><span>服务账号 JSON</span><textarea className="textarea mono" placeholder={form.hasKey ? "已保存服务账号，留空保持不变" : "粘贴 GCP 服务账号 JSON"} value={form.apiKey || ""} onChange={(event) => { const value = event.target.value; let project = form.vertexProject; try { const parsed = JSON.parse(value) as { project_id?: string }; if (!project && parsed.project_id) project = parsed.project_id } catch {} setForm({ ...form, apiKey: value, vertexProject: project }) }} /></label> : <Field label="API Key" type="password" placeholder={form.hasKey ? "已保存密钥，留空保持不变" : ""} value={form.apiKey || ""} onChange={(event) => setForm({ ...form, apiKey: event.target.value })} required={!form.hasKey} />}
              </>
            )}
            <label className="field">
              <span>支持模型</span>
              <div className="row">
                {DEFAULT_MODELS.filter(
                  (item) => item.family === form.family,
                ).map((item) => (
                  <label className="switch" key={item.id}>
                    <input
                      type="checkbox"
                      checked={form.models.includes(item.id)}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          models: event.target.checked
                            ? [...form.models, item.id]
                            : form.models.filter((value) => value !== item.id),
                        })
                      }
                    />
                    <i />
                    {item.name}
                  </label>
                ))}
              </div>
            </label>
            <Toggle
              checked={form.enabled}
              onChange={(event) =>
                setForm({ ...form, enabled: event.target.checked })
              }
            >
              启用
            </Toggle>
          </div>
        </Modal>
      )}
      {remove && (
        <Confirm
          title="删除系统渠道"
          onClose={() => setRemove(undefined)}
          onConfirm={removeChannel}
          label="删除"
        >
          <p>删除“{remove.name}”后，依赖该渠道的模型将不可用。</p>
        </Confirm>
      )}
    </>
  );
}
function Users({ overview }: { overview: AdminOverviewResponse }) {
  const w = useWorkspace();
  const [settings, setSettings] = useState<PlatformSettingsAdminDto>(
    overview.settings,
  );
  const [users, setUsers] = useState<AdminUserDto[]>([]);
  const [codes, setCodes] = useState<RedeemCodeAdminDto[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<AdminUserDto>();
  const [newCodes, setNewCodes] = useState("");
  const [batch, setBatch] = useState({
    credits: 500,
    count: 5,
    maxUsesPerCode: 1,
    prefix: "PRISM",
    expiresInDays: "",
    note: "",
  });
  const load = () => {
    api<{ users: AdminUserDto[] }>("/admin/users").then((result) =>
      setUsers(result.users),
    );
    api<{ codes: RedeemCodeAdminDto[] }>("/admin/redeem-codes").then((result) =>
      setCodes(result.codes),
    );
  };
  useEffect(load, []);
  async function saveSettings() {
    try {
      await api("/admin/settings", "PUT", settings);
      toast("注册策略已保存");
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  async function createCodes() {
    try {
      const result = await api<{ codes: RedeemCodeAdminDto[] }>(
        "/admin/redeem-codes/batch",
        "POST",
        {
          ...batch,
          expiresInDays: batch.expiresInDays
            ? Number(batch.expiresInDays)
            : null,
        },
      );
      setNewCodes(result.codes.map((code) => code.code).join("\n"));
      setCodes((current) => [...result.codes, ...current]);
      toast("兑换码已生成");
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  async function updateUser(
    user: AdminUserDto,
    patch: Record<string, unknown>,
  ) {
    try {
      const result = await api<{ user: AdminUserDto }>(
        "/admin/users/" + user.id,
        "PATCH",
        patch,
      );
      setUsers((current) =>
        current.map((item) => (item.id === user.id ? result.user : item)),
      );
      if (user.id === w.user.id) {
        w.updateCredits(result.user.credits);
        w.refreshUser();
      }
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  const filtered = users.filter((user) =>
    (user.email + user.displayName)
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <>
      <Heading title="用户与兑换码" hint="注册策略、兑换码和额度管理。" />
      <section className="block">
        <h3>注册策略</h3>
        <div className="form two">
          <Toggle
            checked={settings.openRegistration}
            onChange={(event) =>
              setSettings({
                ...settings,
                openRegistration: event.target.checked,
              })
            }
          >
            开放注册
          </Toggle>
          <Field
            label="新用户赠送体验积分"
            type="number"
            min="0"
            value={settings.signupBonusCredits}
            onChange={(event) =>
              setSettings({
                ...settings,
                signupBonusCredits: Number(event.target.value),
              })
            }
          />
        </div>
        <button className="btn primary" onClick={saveSettings}>
          保存注册策略
        </button>
      </section>
      <section className="block">
        <h3>批量生成兑换码</h3>
        <div className="form two">
          <Field
            label="单码积分"
            type="number"
            min="1"
            value={batch.credits}
            onChange={(event) =>
              setBatch({ ...batch, credits: Number(event.target.value) })
            }
          />
          <Field
            label="生成数量"
            type="number"
            min="1"
            max="500"
            value={batch.count}
            onChange={(event) =>
              setBatch({ ...batch, count: Number(event.target.value) })
            }
          />
          <Field
            label="单码可用次数"
            type="number"
            min="1"
            value={batch.maxUsesPerCode}
            onChange={(event) =>
              setBatch({ ...batch, maxUsesPerCode: Number(event.target.value) })
            }
          />
          <Field
            label="前缀"
            value={batch.prefix}
            onChange={(event) =>
              setBatch({ ...batch, prefix: event.target.value })
            }
          />
          <Field
            label="有效天数（可选）"
            type="number"
            value={batch.expiresInDays}
            onChange={(event) =>
              setBatch({ ...batch, expiresInDays: event.target.value })
            }
          />
          <Field
            label="备注"
            value={batch.note}
            onChange={(event) =>
              setBatch({ ...batch, note: event.target.value })
            }
          />
        </div>
        <button className="btn primary" onClick={createCodes}>
          生成兑换码
        </button>
        {newCodes && <Code value={newCodes} />}
        <Table
          headers={[
            "兑换码",
            "面额",
            "已用 / 上限",
            "备注",
            "过期时间",
            "创建时间",
          ]}
        >
          {codes.map((code) => (
            <tr key={code.id}>
              <td>
                <button className="mono link" onClick={() => copy(code.code)}>
                  {code.code}
                </button>
              </td>
              <td>{code.credits}</td>
              <td>
                {code.usedCount} / {code.maxUses}
              </td>
              <td>{code.note || ""}</td>
              <td>{code.expiresAt ? date(code.expiresAt) : "永不过期"}</td>
              <td>{date(code.createdAt)}</td>
            </tr>
          ))}
        </Table>
      </section>
      <section className="block">
        <h3>用户列表与额度管控</h3>
        <Field
          label="搜索用户"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Table
          headers={["用户", "邮箱", "角色", "积分", "作品", "状态", "操作"]}
        >
          {filtered.map((user) => (
            <tr key={user.id}>
              <td>{user.displayName}</td>
              <td>{user.email}</td>
              <td>{user.role}</td>
              <td>{fmt(user.credits)}</td>
              <td>{user.assetCount}</td>
              <td>{user.disabled ? "已禁用" : "正常"}</td>
              <td>
                <div className="row">
                  <button
                    className="btn ghost sm"
                    onClick={() => setSelected(user)}
                  >
                    充扣积分
                  </button>
                  <button
                    className="btn ghost sm"
                    onClick={() =>
                      updateUser(user, {
                        role: user.role === "admin" ? "user" : "admin",
                      })
                    }
                  >
                    {user.role === "admin" ? "设为普通用户" : "设为管理员"}
                  </button>
                  <button
                    className="btn ghost sm"
                    onClick={() =>
                      updateUser(user, { disabled: !user.disabled })
                    }
                  >
                    {user.disabled ? "启用" : "禁用"}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </section>
      {selected && (
        <CreditModal
          user={selected}
          onClose={() => setSelected(undefined)}
          onSave={(patch) => updateUser(selected, patch)}
        />
      )}
    </>
  );
}
function CreditModal({
  user,
  onClose,
  onSave,
}: {
  user: AdminUserDto;
  onClose: () => void;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
}) {
  const [delta, setDelta] = useState(0);
  const [reason, setReason] = useState("管理员调整");
  const { busy, run } = useAction();
  return (
    <Modal
      title="充扣用户积分"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await onSave({ creditDelta: delta, reason });
                onClose();
              })
            }
          >
            {busy ? "保存中…" : "保存"}
          </button>
        </>
      }
    >
      <p className="hint">
        {user.displayName} · 当前 {fmt(user.credits)} 积分
      </p>
      <Field
        label="积分变动"
        type="number"
        value={delta}
        onChange={(event) => setDelta(Number(event.target.value))}
      />
      <Field
        label="原因备注"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </Modal>
  );
}
function Storage({ overview }: { overview: AdminOverviewResponse }) {
  const w = useWorkspace();
  const [settings, setSettings] = useState(overview.settings);
  async function save() {
    try {
      await api("/admin/settings", "PUT", settings);
      w.refreshCatalog();
      toast("存储配置已保存");
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  async function test() {
    try {
      const result = await api<{ message: string; latencyMs: number }>(
        "/admin/storage/test",
        "POST",
        settings,
      );
      toast(result.message + " · " + result.latencyMs + " ms");
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  return (
    <>
      <Heading title="存储驱动与清理" />
      <section className="block">
        <Segment
          label="存储驱动"
          value={settings.storageDriver}
          onChange={(value) =>
            setSettings({ ...settings, storageDriver: value as "local" | "s3" })
          }
          options={[
            ["local", "服务器本地磁盘"],
            ["s3", "S3 兼容存储桶"],
          ]}
        />
        <div className="form two">
          {settings.storageDriver === "local" ? (
            <Field
              label="本地存储路径"
              value={settings.localStoragePath}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  localStoragePath: event.target.value,
                })
              }
            />
          ) : (
            <>
              <Field
                label="Endpoint"
                value={settings.s3.endpoint}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    s3: { ...settings.s3, endpoint: event.target.value },
                  })
                }
              />
              <Field
                label="Region"
                value={settings.s3.region}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    s3: { ...settings.s3, region: event.target.value },
                  })
                }
              />
              <Field
                label="Bucket"
                value={settings.s3.bucket}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    s3: { ...settings.s3, bucket: event.target.value },
                  })
                }
              />
              <Field
                label="Access Key ID"
                value={settings.s3.accessKeyId}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    s3: { ...settings.s3, accessKeyId: event.target.value },
                  })
                }
              />
              <Field
                label="Secret Access Key"
                type="password"
                placeholder={
                  settings.s3.hasSecretKey ? "已保存密钥，留空保持不变" : ""
                }
                value={settings.s3.secretAccessKey || ""}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    s3: { ...settings.s3, secretAccessKey: event.target.value },
                  })
                }
              />
              <Field
                label="Public Base URL"
                value={settings.s3.publicBaseUrl}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    s3: { ...settings.s3, publicBaseUrl: event.target.value },
                  })
                }
              />
              <Toggle
                checked={settings.s3.forcePathStyle}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    s3: {
                      ...settings.s3,
                      forcePathStyle: event.target.checked,
                    },
                  })
                }
              >
                Force Path Style
              </Toggle>
            </>
          )}
        </div>
        <Field
          label="未收藏作品保留天数 (TTL)"
          type="number"
          min="1"
          value={settings.ttlDays}
          onChange={(event) =>
            setSettings({ ...settings, ttlDays: Number(event.target.value) })
          }
        />
        <div className="row">
          <button className="btn primary" onClick={save}>
            保存存储配置
          </button>
          <button className="btn ghost" onClick={test}>
            测试读写连通性
          </button>
          <button
            className="btn danger"
            onClick={() =>
              api<{ deletedCount: number }>("/admin/storage/cleanup", "POST")
                .then((result) =>
                  toast("已清理 " + result.deletedCount + " 件过期作品"),
                )
                .catch((error) => toast(messageOf(error), true))
            }
          >
            立即清理过期未收藏作品
          </button>
        </div>
      </section>
    </>
  );
}
function Logs({ settings }: { settings: PlatformSettingsAdminDto }) {
  const [mask, setMask] = useState(settings.maskPrivatePrompts);
  const [mode, setMode] = useState<"generation" | "audit">("generation");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<{
    generationLogs: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  }>({ generationLogs: [], auditLogs: [] });
  const reload = () =>
    api<typeof data>("/admin/logs")
      .then(setData)
      .catch((error) => toast(messageOf(error), true));
  useEffect(() => {
    void reload();
  }, []);
  const rows =
    mode === "generation"
      ? data.generationLogs.filter((row) =>
          JSON.stringify(row).toLowerCase().includes(query.toLowerCase()),
        )
      : data.auditLogs.filter((row) =>
          JSON.stringify(row).toLowerCase().includes(query.toLowerCase()),
        );
  return (
    <>
      <Heading title="全局双审计日志" />
      <section className="block">
        <Toggle
          checked={mask}
          onChange={async (event) => {
            setMask(event.target.checked);
            await api("/admin/settings", "PUT", {
              maskPrivatePrompts: event.target.checked,
            });
            reload();
          }}
        >
          个人私有渠道提示词脱敏
        </Toggle>
        <div className="row">
          <Segment
            label="日志类型"
            value={mode}
            onChange={(value) => setMode(value as typeof mode)}
            options={[
              ["generation", "全站生图调用日志"],
              ["audit", "全站安全审计日志"],
            ]}
          />
          <Field
            label="关键词"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {mode === "generation" ? (
          <Table headers={["时间", "用户", "模型", "状态", "耗时", "积分"]}>
            {rows.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.createdAt)}</td>
                <td>{String(row.userEmail || row.userId)}</td>
                <td>{String(row.model)}</td>
                <td>{String(row.status)}</td>
                <td>{String(row.latencyMs)} ms</td>
                <td>{String(row.creditsCharged)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Table headers={["时间", "用户", "事件", "目标", "详情", "IP"]}>
            {rows.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.createdAt)}</td>
                <td>{String(row.userEmail || row.userId || "")}</td>
                <td>{String(row.action)}</td>
                <td>{String(row.target || "")}</td>
                <td>{String(row.detail)}</td>
                <td>{String(row.ip || "")}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
