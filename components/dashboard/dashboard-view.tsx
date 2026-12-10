import {
  ArrowRight,
  Bell,
  Books,
  CalendarDots,
  ChatCircleDots,
  ClockCountdown,
  Table,
} from "@phosphor-icons/react/dist/ssr";

import { SharedTransition, TransitionLink } from "@/components/app-shell/transitions";
import { PageFrame, RouteHeader } from "@/components/app-shell/workspace-frame";
import { Badge, Card } from "@/components/ui";
import type { AppRuntimeConfig } from "@/lib/app-config";
import { calendarDate, dateTimeFormatter } from "@/lib/date-time";
import type { DashboardProjection } from "@/lib/moodle/queries/dashboard-model";
import styles from "./dashboard-view.module.css";

export function DashboardView({ config, data }: Readonly<{
  config: AppRuntimeConfig;
  data: DashboardProjection;
}>) {
  const dateTimeFormat = dateTimeFormatter(config.locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: config.timeZone,
  });
  const timeFormat = dateTimeFormatter(config.locale, { timeStyle: "short", timeZone: config.timeZone });
  const dayFormat = dateTimeFormatter(config.locale, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
    weekday: "short",
  });
  const scheduledDays = data.horizon.filter((day) => day.events.length > 0);
  const today = data.horizon[0]?.dateKey;
  const nextUp = data.nextUp;

  return (
    <PageFrame
      content={(
        <div className={styles.board}>
          <Card aria-labelledby="deadline-title" className={styles.nextPanel} padding="spacious" tone="elevated">
            <h2 className={styles.panelTitle} id="deadline-title"><ClockCountdown aria-hidden size={20} />次にやること</h2>
            {nextUp === null ? (
              <div className={styles.nextContent}>
                <p className={styles.nextTitle}>確認が必要な締切はありません</p>
                <TransitionLink className={styles.textAction} href="/courses" intent="switch">
                  コースを見る <ArrowRight aria-hidden size={16} />
                </TransitionLink>
              </div>
            ) : (
              <div className={styles.nextContent}>
                <div className={styles.nextMeta}>
                  <Badge tone={nextUp.status === "overdue" ? "error" : "warning"}>
                    {nextUp.status === "overdue" ? "期限超過" : "次の締切"}
                  </Badge>
                  <time dateTime={new Date(nextUp.startsAt * 1_000).toISOString()}>
                    {dateTimeFormat.format(nextUp.startsAt * 1_000)}
                  </time>
                </div>
                <h3 className={styles.nextTitle}>{nextUp.name}</h3>
                <p className={styles.secondaryText}>{nextUp.courseName}</p>
                <TransitionLink
                  className={styles.primaryAction}
                  href={nextUp.activityHref ?? `/courses/${nextUp.courseId}`}
                  intent="drill-in"
                >
                  {nextUp.activityHref === null ? "コースを開く" : "活動を開く"} <ArrowRight aria-hidden size={16} />
                </TransitionLink>
              </div>
            )}
          </Card>

          <Card aria-labelledby="quick-access-title" className={styles.quickPanel}>
            <h2 className={styles.panelTitle} id="quick-access-title">クイックアクセス</h2>
            <ul className={styles.rows}>
              <li><TransitionLink className={styles.quickLink} href="/timetable" intent="switch">
                <Table aria-hidden size={20} /><span>時間割</span><ArrowRight aria-hidden size={15} />
              </TransitionLink></li>
              <li><TransitionLink className={styles.quickLink} href="/messages" intent="switch">
                <ChatCircleDots aria-hidden size={20} /><span>メッセージ</span><ArrowRight aria-hidden size={15} />
              </TransitionLink></li>
              <li><TransitionLink className={styles.quickLink} href="/notifications" intent="switch">
                <Bell aria-hidden size={20} /><span>通知</span>
                {data.unreadCount > 0 ? <Badge tone="info">未読 {data.unreadCount}</Badge> : <ArrowRight aria-hidden size={15} />}
              </TransitionLink></li>
            </ul>
          </Card>

          <Card aria-labelledby="timeline-title" className={styles.timelinePanel}>
            <header className={styles.panelHeader}>
              <h2 className={styles.panelTitle} id="timeline-title"><CalendarDots aria-hidden size={20} />直近7日の予定</h2>
              <TransitionLink className={styles.textAction} href="/calendar" intent="switch">カレンダーへ <ArrowRight aria-hidden size={15} /></TransitionLink>
            </header>
            {scheduledDays.length === 0 ? <p className={styles.emptyText}>この7日間に予定はありません。</p> : (
              <div className={styles.schedule}>
                {scheduledDays.map((day) => (
                  <section className={styles.day} key={day.dateKey}>
                    <h3 className={styles.dayTitle}><time dateTime={day.dateKey}>{dayFormat.format(calendarDate(day.dateKey))}</time></h3>
                    <ul className={styles.rows}>
                      {day.events.map((event) => (
                        <li key={event.id}>
                          <TransitionLink
                            className={styles.eventLink}
                            href={event.activityHref ?? "/calendar"}
                            intent={event.activityHref === null ? "switch" : "drill-in"}
                          >
                            <time dateTime={new Date(event.startsAt * 1_000).toISOString()}>{timeFormat.format(event.startsAt * 1_000)}</time>
                            <span className={styles.rowCopy}><strong>{event.name}</strong><small>{event.courseName}</small></span>
                            <ArrowRight aria-hidden size={15} />
                          </TransitionLink>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Card>

          <Card aria-labelledby="courses-title" className={styles.coursesPanel}>
            <header className={styles.panelHeader}>
              <h2 className={styles.panelTitle} id="courses-title"><Books aria-hidden size={20} />コース</h2>
              <TransitionLink className={styles.textAction} href="/courses" intent="switch">コース一覧へ <ArrowRight aria-hidden size={15} /></TransitionLink>
            </header>
            {data.recentCourses.length === 0 ? <p className={styles.emptyText}>表示できるコースはありません。</p> : (
              <ul className={styles.rows}>
                {data.recentCourses.map((course) => (
                  <li key={course.id}>
                    <TransitionLink className={styles.courseLink} href={`/courses/${course.id}`} intent="drill-in">
                      <span className={styles.rowCopy}>
                        <SharedTransition identifier={course.id} kind="course"><strong>{course.name}</strong></SharedTransition>
                        {course.shortName === course.name ? null : <small>{course.shortName}</small>}
                      </span>
                      <ArrowRight aria-hidden size={16} />
                    </TransitionLink>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      header={<RouteHeader eyebrow={today === undefined ? undefined : dayFormat.format(calendarDate(today))} title="学習ワークスペース" />}
      mode="overview"
      width="full"
    />
  );
}
