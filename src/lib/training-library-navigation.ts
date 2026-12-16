export type TrainingLibrarySection = "video" | "exercise";

const libraryRoot = "/health?view=training-library";

export function parseTrainingLibrarySection(value: unknown): TrainingLibrarySection | undefined {
  return value === "video" || value === "exercise" ? value : undefined;
}

export function trainingLibraryHref(section: TrainingLibrarySection): string {
  return `${libraryRoot}&section=${section}`;
}

export function isSplitTrainingLibraryPath(path: string): boolean {
  return path === trainingLibraryHref("video") || path === trainingLibraryHref("exercise");
}
