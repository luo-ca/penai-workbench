// PenAI 设计系统统一出口。
export { cn } from "./cn";
export { ThemeProvider, useTheme, type ThemeChoice } from "./theme";
export { useSemanticColors, type SemanticColors } from "./useSemanticColors";
export { QueryProvider, LIVE } from "./query";
export { zodResolver } from "./zodResolver";

export { buttonVariants, Button, type ButtonProps } from "./Button";
export { IconButton, type IconButtonProps } from "./IconButton";
export { Spinner } from "./Spinner";
export { Input, Textarea, type InputProps, type TextareaProps } from "./Input";
export { Select, NativeSelect, type NativeSelectProps } from "./Select";
export { Switch, Checkbox } from "./Switch";
export { Field } from "./Field";

export { Modal, type ModalProps } from "./Modal";
export { Drawer, type DrawerProps } from "./Drawer";
export { ConfirmProvider, useConfirm, useOptionalConfirm, type ConfirmOptions } from "./ConfirmDialog";
export { ConfirmButton, type ConfirmButtonProps } from "./ConfirmButton";
export { RowAction, type RowActionProps } from "./RowAction";
export { DropdownMenu } from "./DropdownMenu";
export { Tooltip, TooltipProvider } from "./Tooltip";
export { Popover } from "./Popover";
export { toast, PenaiToaster } from "./toaster";
export { ErrorBoundary, type ErrorBoundaryProps } from "./ErrorBoundary";

export { Table, THead, TBody, TR, TH, TD, DataTable, type DataTableColumn, type DataTableProps } from "./Table";
export { Pager } from "./Pager";
export { StatusPill, statusLabel, resolveTaskStatusMeta, type StatusTone, type StatusPillProps } from "./StatusPill";
export { Alert, type AlertProps, type AlertTone } from "./Alert";
export { CopyButton, type CopyButtonProps } from "./CopyButton";
export { DateTimeInput, type DateTimeInputProps } from "./DateTimeInput";
export { SafeMarkdown, safeMarkdownUrl, type SafeMarkdownProps } from "./SafeMarkdown";
export { SeverityBadge, type Severity } from "./SeverityBadge";
export { MetricStrip, type MetricItem, type MetricTone } from "./MetricStrip";
export { JsonView } from "./JsonView";
export { CodeBlock } from "./CodeBlock";
export { EmptyState } from "./EmptyState";
export { Skeleton, SkeletonText } from "./Skeleton";
export { ErrorState } from "./ErrorState";
export { PageHeader } from "./PageHeader";
export { SectionCard } from "./SectionCard";
export { Tabs } from "./Tabs";
export { Breadcrumb, type BreadcrumbItem } from "./Breadcrumb";
export { SplitView } from "./SplitView";
export { SimpleSelect } from "./SimpleSelect";
export { MultiSelect } from "./MultiSelect";
export { fmtNum, fmtCompact, fmtTime, fmtShortTime } from "./format";
