"use client";

import styles from "./course-list.module.css";
import { Books, Eye, EyeSlash, MagnifyingGlass, Star, X } from "@phosphor-icons/react";
import ky from "ky";
import { useMemo, useRef, useState } from "react";

import { SharedTransition, TransitionLink } from "@/components/app-shell/transitions";
import { Badge, Button, Card, EmptyState, Field, IconButton, Notice } from "@/components/ui";
import { useLocalStorageValue } from "@/components/ui/use-local-storage-value";
import type { AppRuntimeConfig } from "@/lib/app-config";
import {
  filterCourseItems,
  type CourseClassification,
  type CourseListItem,
} from "@/lib/moodle/queries/courses-model";

const CLASSIFICATIONS = ["active", "future", "past"] as const;
type CourseFilter = "all" | "hidden" | CourseClassification;
const CLASSIFICATION_COPY: Readonly<
  Record<CourseClassification, Readonly<{ label: string; tone: "success" | "info" | "neutral" }>>
> = {
  active: { label: "受講中", tone: "success" },
  future: { label: "開始前", tone: "info" },
  past: { label: "終了", tone: "neutral" },
};

function coursePeriod(course: CourseListItem, format: Intl.DateTimeFormat): string | null {
  const start = course.startDate ? format.format(course.startDate * 1_000) : null;
  const end = course.endDate ? format.format(course.endDate * 1_000) : null;
  if (start && end) return `${start} – ${end}`;
  if (start) return `${start} 開始`;
  if (end) return `${end} 終了`;
  return null;
}

function initialFavorites(courses: readonly CourseListItem[]): ReadonlySet<number> {
  const ids = new Set<number>();
  for (const course of courses) {
    if (course.isFavourite) ids.add(course.id);
  }
  return ids;
}

export function CourseList({ canFavorite, config, courses, preferenceScope }: Readonly<{
  canFavorite: boolean;
  config: AppRuntimeConfig;
  courses: readonly CourseListItem[];
  preferenceScope: string;
}>) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [courseFilter, setCourseFilter] = useState<CourseFilter>("all");
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [favorites, setFavorites] = useState<ReadonlySet<number>>(() => initialFavorites(courses));
  const [pendingFavorite, setPendingFavorite] = useState<number | null>(null);
  const [favoriteError, setFavoriteError] = useState("");
  const storageKey = `next-moodle:hidden-courses:${preferenceScope}`;
  const [hiddenValue, setHiddenValue] = useLocalStorageValue(storageKey, "[]");
  const hiddenCourses = useMemo<ReadonlySet<number>>(() => {
    try {
      const value: unknown = JSON.parse(hiddenValue);
      return Array.isArray(value) ? new Set(value.filter((id): id is number => Number.isSafeInteger(id) && id > 0)) : new Set();
    } catch {
      return new Set();
    }
  }, [hiddenValue]);
  const filtered = useMemo(() => filterCourseItems(courses, query).filter((course) => {
    const hidden = hiddenCourses.has(course.id);
    const matchesClassification = courseFilter === "hidden"
      ? hidden
      : !hidden && (courseFilter === "all" || course.classification === courseFilter);
    return matchesClassification && (!favoriteOnly || favorites.has(course.id));
  }), [courseFilter, courses, favoriteOnly, favorites, hiddenCourses, query]);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(config.locale, {
    dateStyle: "medium", timeZone: config.timeZone,
  }), [config.locale, config.timeZone]);
  const filtersApplied = query.trim() !== "" || favoriteOnly || courseFilter !== "all";

  function resetFilters(): void {
    setQuery("");
    setCourseFilter("all");
    setFavoriteOnly(false);
    searchRef.current?.focus();
  }

  async function toggleFavourite(course: CourseListItem): Promise<void> {
    if (!canFavorite || pendingFavorite !== null) return;
    const favourite = !favorites.has(course.id);
    setFavoriteError("");
    setPendingFavorite(course.id);
    try {
      await ky.post(`/api/courses/${course.id}/favourite`, { json: { favourite }, retry: 0 });
      setFavorites((current) => {
        const next = new Set(current);
        if (favourite) next.add(course.id); else next.delete(course.id);
        return next;
      });
    } catch {
      setFavoriteError("接続を確認して、もう一度お試しください。");
    } finally {
      setPendingFavorite(null);
    }
  }

  function toggleHidden(courseId: number): void {
    const next = new Set(hiddenCourses);
    if (next.has(courseId)) next.delete(courseId); else next.add(courseId);
    setHiddenValue(JSON.stringify([...next]));
  }

  if (courses.length === 0) {
    return (
      <EmptyState icon={<Books aria-hidden size={22} />} title="表示できる受講コースはありません">
        コースへの登録が反映されると、ここに表示されます。
      </EmptyState>
    );
  }

  return (
    <div className={styles.browser}>
      <section aria-label="コースを検索・絞り込み" className={styles.controls}>
        <div className={styles.searchRow}>
          <Field
            className={styles.searchInput}
            leading={<MagnifyingGlass aria-hidden size={19} />}
            id="course-search"
            label="コースを検索"
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="コース名または略称"
            ref={searchRef}
            type="search"
            value={query}
            trailing={query === "" ? undefined : <IconButton icon={<X aria-hidden size={16} />} label="検索語をクリア" onClick={() => { setQuery(""); searchRef.current?.focus(); }} variant="ghost" />}
          />
        </div>
        <div className={styles.filterRow}>
          <div aria-label="受講状況" className={styles.filters} role="group">
            <Button aria-pressed={courseFilter === "all"} className={styles.filter} onClick={() => setCourseFilter("all")} size="compact" variant="ghost">すべて</Button>
            {CLASSIFICATIONS.map((classification) => (
              <Button aria-pressed={courseFilter === classification} className={styles.filter} key={classification} onClick={() => setCourseFilter(classification)} size="compact" variant="ghost">{CLASSIFICATION_COPY[classification].label}</Button>
            ))}
          </div>
          <div aria-label="表示設定" className={styles.filters} role="group">
            {canFavorite ? <Button aria-pressed={favoriteOnly} className={styles.filter} icon={<Star aria-hidden size={16} weight={favoriteOnly ? "fill" : "regular"} />} onClick={() => setFavoriteOnly((current) => !current)} size="compact" variant="ghost">スター付き</Button> : null}
            <Button aria-pressed={courseFilter === "hidden"} className={styles.filter} icon={<EyeSlash aria-hidden size={16} />} onClick={() => setCourseFilter(courseFilter === "hidden" ? "all" : "hidden")} size="compact" variant="ghost">非表示 {hiddenCourses.size}</Button>
          </div>
        </div>
      </section>
      <div className={styles.results}>
        <p aria-live="polite">{filtered.length}件のコースを表示</p>
        {filtersApplied ? <Button onClick={resetFilters} size="compact" variant="ghost">条件をクリア</Button> : null}
      </div>
      {favoriteError === "" ? null : <Notice title="スターを更新できませんでした" tone="error" urgent><p>{favoriteError}</p></Notice>}
      {filtered.length === 0 ? (
        <EmptyState icon={<MagnifyingGlass aria-hidden size={22} />} title={courseFilter === "hidden" && hiddenCourses.size === 0 ? "非表示のコースはありません" : "条件に一致するコースはありません"}>
          {courseFilter === "hidden" && hiddenCourses.size === 0 ? "非表示にしたコースはここから一覧へ戻せます。" : "検索語を変えるか、絞り込みを解除してください。"}
        </EmptyState>
      ) : (
        (courseFilter === "hidden" ? ["hidden"] as const : CLASSIFICATIONS).map((classification) => {
          const group = classification === "hidden" ? filtered : filtered.filter((course) => course.classification === classification);
          if (group.length === 0) {
            return null;
          }
          const copy = classification === "hidden" ? { label: "非表示済み", tone: "neutral" as const } : CLASSIFICATION_COPY[classification];
          return (
            <Card key={classification}>
              <header className={styles.groupHeader}>
                <h2>{copy.label}</h2>
                <Badge tone={copy.tone}>{group.length}コース</Badge>
              </header>
              <div data-testid={`course-list-${classification}`}>
                <ul className={styles.list}>
                  {group.map((course) => (
                    <li className={styles.row} key={course.id}>
                      <TransitionLink aria-label={course.name} className={styles.courseLink} href={`/courses/${course.id}`} intent="drill-in">
                        <span className={styles.courseIcon}>
                          <Books aria-hidden size={21} weight="regular" />
                        </span>
                        <span className={styles.courseTitle}>
                          <SharedTransition identifier={course.id} kind="course"><strong>{course.name}</strong></SharedTransition>
                          {course.shortName === course.name ? null : <small>{course.shortName}</small>}
                        </span>
                        <span className={styles.coursePeriod}>{coursePeriod(course, dateFormat)}</span>
                      </TransitionLink>
                      <div className={styles.rowActions}>
                        {canFavorite ? <IconButton aria-pressed={favorites.has(course.id)} className={styles.favorite} disabled={pendingFavorite !== null} icon={<Star aria-hidden size={19} weight={favorites.has(course.id) ? "fill" : "regular"} />} label={favorites.has(course.id) ? `${course.name}のスターを解除` : `${course.name}にスターを付ける`} onClick={() => void toggleFavourite(course)} variant="ghost" /> : null}
                        <IconButton icon={hiddenCourses.has(course.id) ? <Eye aria-hidden size={19} /> : <EyeSlash aria-hidden size={19} />} label={hiddenCourses.has(course.id) ? `${course.name}を一覧へ戻す` : `${course.name}を一覧から非表示`} onClick={() => toggleHidden(course.id)} variant="ghost" />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}
