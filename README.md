# 空闲教室（`dsh-ustc-classrooms`）

按**校区与时间**查询中国科大公开教室使用记录，给出「按公开记录推断空闲」的教室。可对照个人课表，也可在官方查询不可用时导入本地排课表。

- 不读取、不保存学号、密码、Cookie 或任何登录凭据；官方查询使用学校公开页面，不需要登录。
- **不会把失败当作空闲**：官方接口请求失败、返回异常或格式无法识别时，结果为空并提示原因；只有已导入且覆盖该日期的课表才会回退展示，并明确标出覆盖范围。
- 查询结果依据公开使用记录推断，**不代表教室可预约、已开放或已获使用许可**；部分公开数据可能次日更新。

## 功能

- **官方公开查询**：解析学校「教室使用情况查询」的公开接口，按日期、时间段、校区、教学楼、最少座位数和关键词筛选。支持东区、西区、中区、高新区、太湖路园区，共 16 栋楼、257 间公开目录教室。
- **个人课表冲突（可选）**：已连接校园工作台并登录学校账号时，通过宿主只读 `schoolData.timetable` 读取当天个人课表；默认隐藏与个人课程冲突的空闲教室，取消勾选则保留并标注冲突。未连接或读取失败不影响公开查询。
- **离线课表导入**：支持 JSON 与 CSV，文件只保存在本机校园工作台配置目录 `ustc-classrooms/timetable-import.json`，最大 512 KB。导入数据只用于判断显式声明覆盖的教室；未列入覆盖清单的教室状态未知，不代表空闲。
- **AI 对话工具**：通过独立 MCP 服务向 DSH 提供 `ustc_classrooms_find` 与 `ustc_classrooms_status`，可让 AI 按校区、日期与时段查询空闲教室。
- **独立可用**：在校园工作台「校务」页注册「空闲教室」服务卡片；无宿主组件库时自动降级为原生控件，样式与深浅色使用宿主 MD3 Token。

## 需要什么

- 在 DeepSeek Harness（DSH）中可独立使用 AI 查询。使用「校务」卡片需安装并启用「科大校园工作台（`dsh-ustc-campus`）」。
- 个人课表冲突检查需要校园工作台 `1.0.0-beta.6` 及以上，并在工作台内登录学校账号；没有工作台或未登录时仍可查询公开数据。
- 本机可访问 `https://catalog.ustc.edu.cn`。插件不保存官方查询缓存，只做短时内存缓存（2 分钟）。

## 安装与使用

从 [GitHub Releases](https://github.com/TwinJades/dsh-ustc-classrooms/releases) 下载 `.tgz` 后在 DSH 中本地安装。

打开校园工作台的「校务」页，在「空闲教室」卡片中选择校区、日期、起止时间与教学楼，点击「查询空闲教室」。点击「对照学校官方教室查询」可到官方页面核对。

### 离线课表格式

**JSON（推荐，可声明完整覆盖）**

```json
{
  "version": 1,
  "source": "院系课表导出",
  "coverage": {
    "from": "2026-12-21",
    "through": "2026-12-25",
    "rooms": ["1101", "3C102"]
  },
  "entries": [
    { "date": "2026-12-21", "room": "1101", "start": "08:00", "end": "09:35", "title": "高等数学" }
  ]
}
```

- `coverage.rooms` 必须是官方教室目录中的教室编号（如 `1101`、`3C102`、`GT-B211`、`TH-A101`）。只有清单内教室在声明日期范围内可按记录判断空闲；其他教室状态未知。
- 省略 `coverage` 时按「仅占用记录」处理：只能识别已记录的占用，**不能证明任何教室空闲**。

**CSV**

必需列：`date,room,start,end`（可选 `title`）。可加注释行声明完整覆盖：

```csv
# coverage-from=2026-12-21
# coverage-through=2026-12-25
# coverage-rooms=1101;3C102
date,room,start,end,title
2026-12-21,1101,08:00,09:35,高等数学
```

没有覆盖声明的 CSV 同样只能识别占用，不能据此判断空闲。时间区间按 `[开始, 结束)` 判断，结束须晚于开始。

## AI 工具

`ustc_classrooms_find` 参数：`campus`（必需，中文校区名）、`date`、`startTime`、`endTime`、`building`、`minSeats`、`keyword`、`mode`（`auto` / `official` / `import`）、`excludePersonalConflicts`、`limit`。返回来源、覆盖范围、完整性、推断空闲教室、个人课表冲突与警告，`officialLookupUrl` 始终指向官方查询页。

`ustc_classrooms_status` 返回目录、个人课表连接状态与已导入课表的覆盖摘要，不访问网络。

## 隐私与安全

- 官方接口为 `https://catalog.ustc.edu.cn/api/teach/timetable-public-all/{date}`，只发送公开查询所需请求头，不携带 Cookie、凭据或登录态。
- 个人课表只通过宿主只读 `schoolData.timetable` 读取，插件不接触统一的学校会话、Cookie、密码或 `withSchoolRequest`。
- 导入文件仅保存在本机配置目录；可随时在卡片中「清除导入」。不包含任何账号数据上传逻辑。
- 不调用写接口，不修改教务数据，不预约教室，不绕过任何访问控制。

## 数据来源与核对

- [中国科学技术大学教务处 · 链接](https://www.teach.ustc.edu.cn/category/link)（列出「空闲教室查询」入口）
- [学校官方教室使用情况查询](https://catalog.ustc.edu.cn/query/classroom)（公开页面；教室目录与公开使用记录）
- [学校官方教室使用情况公开接口](https://catalog.ustc.edu.cn/api/teach/timetable-public-all/2026-12-21)（页面实际调用的公开 JSON，无需登录；插件按日期调用）
- [教学楼教室示意图](https://www.teach.ustc.edu.cn/service/svc-resource/12388.html)（核对东区/西区等教学楼校区归属）
- [Enthusjast/USTC-catalog-CLI](https://github.com/Enthusjast/USTC-catalog-CLI)（公开同类实现与使用指南；用于交叉核对 257 间教室目录及「无法判断/按公开记录推断空闲」语义）
- [dsh-ustc-campus 插件开发指南](https://github.com/TwinJades/dsh-ustc-campus/blob/v1.0.0-beta.6/docs/plugin-development.md) 与公开示例 [ustc-qoder-credits](https://github.com/TwinJades/ustc-qoder-credits)、[dsh-ustc-notifai](https://github.com/Enthusjast/dsh-ustc-notifai)

**覆盖限制**：官方目录仅包含公开查询页面列出的启用且可排课/借用教室；官方返回中未提供教室号、楼栋不匹配或不在目录中的记录会计为「未定位」，结果标为不完整并仅按可定位记录推断；某教室出现时间异常记录时整间标为「无法判断」，不列为空闲。周末、假期与临时封楼同样以公开记录为准。

## 开发

```sh
npm install
npm run build
npm test
```

`npm run build` 用 esbuild 将 `src/client.mjs` 打包为 `lib/client.js`；发布前请确保已构建，并将 `npm pack` 生成的 `.tgz` 附在 GitHub Release 中。测试全部为本地确定性单元/集成测试，不依赖在线接口。

作者：TwinJades · 仓库：<https://github.com/TwinJades/dsh-ustc-classrooms>
