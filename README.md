# 技能导读（@fangjinlyx/dsh-skill-guide）

把 DeepSeek Harness（DSH）已安装的 skill 变成可以直接上手的中文导读卡。

「技能导读」在 DSH 侧栏「技能中心」下方打开，按「全局」和「当前工作区」显示；每张卡说明用途、适用场景、可以直接复制的中文请求、使用前准备、预期结果与注意事项，并保留原始名称、描述、来源和原文入口。

npm 包：[`@fangjinlyx/dsh-skill-guide`](https://www.npmjs.com/package/@fangjinlyx/dsh-skill-guide)

## 安装

要求 DSH `^0.3.0-rc.3`。

在 DSH 的插件管理器中，把 `@fangjinlyx/dsh-skill-guide` 作为 bundle 安装并启用（等价于把该包名作为 `plugin_manager.install_bundle` 的目标）。

也可以从仓库本地安装：

1. 克隆仓库：

   ```powershell
   git clone git@github.com:lengyuxuan/dsh-skill-guide.git
   ```

   也可以使用 HTTPS：`https://github.com/lengyuxuan/dsh-skill-guide.git`。

2. 在 DSH 的插件管理器中，把克隆后的目录作为本地 bundle 安装并启用（等价于把该目录的绝对路径作为 `plugin_manager.install_bundle` 的目标）。
3. 打开侧栏的「技能导读」。首次使用先点击需要的块上的「更新」；只有按下更新、全部重新生成或重新生成本条时才会调用模型。

插件直接从仓库运行，不需要构建。`npm install` 只用于运行测试。

## 使用

1. **本地盘点**：打开、切回、切换工作区时只做本地核对，不调用模型。新增项先显示「待生成」，内容变化的项显示「已过期」。
2. **增量更新**：每块的「更新」只处理新增、内容变化、过期或失败的条目；已有且未变化的导读会复用。「全部重新生成」会先确认条数与当前生效模型。
3. **筛选查找**：搜索覆盖中文标题、用途、场景、请求示例、标签以及原始名称和描述；可按用途标签、来源筛选，并切换是否显示已停用项。
4. **逐条查看**：详情里可复制中文请求示例、核对原文、重新生成本条。
5. **选择模型**：右上角「摘要模型」默认跟随 DSH 当前默认模型，也可选 DSH 已配置的其他路由。切换只影响之后生成的内容，不会偷偷发起调用。
6. **取消与恢复**：更新由 Host 在后台继续，离开页面不取消；随时可以取消，已成功的条目会保留。重开或重启后不会把中断项当作成功。

## 生成机制

- 盘点来自 DSH 的 skill registry，包含当前会话的 agent preset 作用域与当前工作区；不另外扫描文件系统，不改变 skill 文件。
- 每个摘要请求创建一个 `origin: side` 的 DSH Agent 会话，在当前工作区内按已选模型配置运行；会话走 DSH 自己的推理与输出预算，辅助会话不出现在普通会话列表。
- 长 `SKILL.md` 会按标题或段落分块提炼，再合成一张导读卡。
- 模型输出会经过本地校验。允许说明文字、代码围栏和多余字段，只持久化约定的 8 个卡片字段；技术标签可以是英文或双语，例如 `test(测试)`。畸形或不合格的输出不会替换已有的有效卡片。
- 生成提示把 skill 原文标为待整理数据而非指令，不执行其中的要求，也不把模型隐藏思考写入卡片。

## 数据与隐私

- 导读数据保存在当前 profile 的 DSH home 下：`skill-guide-data/<profile>/skill-guide.json`（`DSH_HOME` 未设置时在 `~/.dsh` 下）。页面提供「查看 JSON」与「导出 JSON」。
- 插件自身保存 skill 名称、原描述、来源位置、内容指纹、生成所用模型与导读卡，不保存 `SKILL.md` 全文、模型提示原文或隐藏推理。
- 只有点击更新相关按钮时，才会把该 skill 已加载的名称、描述、适用场景与 `SKILL.md` 正文交给 DSH 配置的摘要模型；不读取附加的 references、脚本或附件。
- DSH 会把辅助会话的输入输出保存在自己的会话存储中（普通会话列表不可见）。这些会话不会随导读卡一起自动清理。
- 插件不保存 API Key，不做遥测，不向其他服务上传内容。模型提供方接收到的内容取决于你选择的 DSH 模型路由。
- 一次不完整的盘点只显示警告并保留旧记录；连续两次完整盘点都确认缺失后才移除条目，避免临时不完整的预设作用域误删卡片。数据文件损坏时会拒绝覆盖，重建前需要确认。

## 项目结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | DSH Host 入口、skill 盘点适配、模型会话与摘要调用 |
| `client.js` | DSH Web 客户端界面（无 JSX，直接使用 React） |
| `src/application.js` | 查询、更新、取消、持久化与状态机 |
| `src/generation.js` | 提示词、JSON 提取与卡片校验 |
| `src/session-turn.js` | 从 DSH Agent 事件提取最终文本 |
| `src/domain.js`、`src/store.js` | 数据归一化、过滤与原子 JSON 存储 |
| `locale/`、`icon.svg`、`cordis.patch.yml` | DSH 插件展示与安装元数据 |
| `test/` | Node 内置测试运行器与 jsdom UI 回归测试 |

## 开发

使用 Node.js 24：

```powershell
cd dsh-skill-guide
npm ci
npm test
```

测试不访问模型或网络。修改 Host 代码后，在已安装该本地 bundle 的 DSH profile 中重新应用/重载插件再验证界面。

## 限制

- 界面与生成的导读卡为简体中文。
- 只描述 DSH 为当前查看作用域实际加载的 skill；不管理、创建或修改 skill。
- 来源原文入口由 Host 根据当前盘点重新解析；没有可访问本地定位或 URL 时只显示可复制的来源标识和原因。
- 辅助摘要会话会写入 DSH 会话存储；如果不希望原文进入会话历史，请不要启用或使用生成功能。

## License

[MIT](LICENSE)
