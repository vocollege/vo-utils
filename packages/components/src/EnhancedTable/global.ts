import { ApolloClient, DocumentNode } from "@apollo/client";
import { useStyles } from "./styles";
import { GeneralObject } from "@vocollege/app/dist/global";
import React from "react";
import { Sheet } from "../DownloadExcelButton";

export interface EnhancedTableOperations {
  category: string;
  get: DocumentNode;
  delete?: DocumentNode | undefined;
}

export interface EnhancedTableColumns {
  title: string;
  field: string;
  width?: number | string;
  render?: (cellData: any) => void;
  disableSort?: boolean;
}

export interface EnhancedTableProps {
  title?: string;
  columns: EnhancedTableColumns[];
  addItem?: () => void;
  editItem?: (id: any, row?: any) => void;
  openItem?: (id: any, row?: any) => void;
  operations: EnhancedTableOperations;
  className?: string;
  order?: string;
  orderBy?: string;
  primaryField?: string;
  client?: ApolloClient<object>;
  actionButtons?: string[];
  renderActionButtons?: (row: any, index: number) => React.ReactElement;
  refetch?: () => void;
  labels?: {
    deleted?: string;
  };
  classes?: {
    paper?: string;
    table?: string;
  };
  queryVariables?: GeneralObject;
  querySearchVariables?: GeneralObject;
  onDelete?: (data: any) => void;
  enableSearch?: boolean;
  filters?: EnhancedTableFilter[];
  resetPageOnQueryChange?: boolean;
  onDataChange?: (data: any) => void;
  actionButtonIsDisabled?: (action: string, row?: GeneralObject) => boolean;
  excelQuery?: DocumentNode | undefined;
  showExcelDownload?: (filters: EnhancedTableSelectedFilter[]) => boolean;
  excelQueryProps?: any;
  excelDownloadFilename?: string;
  handleExcelQueryData?: (data: any) => Sheet[] | null;
}

export interface EnhancedTableHeadProps {
  classes: ReturnType<typeof useStyles>;
  order: "desc" | "asc" | undefined;
  orderBy: string;
  onRequestSort: (event: React.MouseEvent<unknown>, property: string) => void;
  columns: EnhancedTableColumns[];
  actionButtons?: boolean;
}

export interface EnhancedTableToolbarProps {
  title?: string;
  total?: number;
  addItem?: () => void;
  enableSearch?: boolean;

  SearchFieldProps?: EnhancedTableSearchFieldProps;
  FiltersProps?: EnhancedTableFiltersProps;

  excelQuery?: DocumentNode | undefined;
  excelDownloadFilename?: string;
  handleExcelQueryData?: (data: any) => Sheet[] | null;
  ExcelFiltersProps?: any;
}

export interface EnhancedTableStatusCellProps {
  data: any;
}

export interface EnhancedTableRolesProps {
  data: any;
  classesMap?: GeneralObject;
}

export interface EnhancedTableUserActiveProps {
  data: any;
}

export interface EnhancedTableApplicationsStatusProps {
  data: any;
}

export interface EnhancedTableSearchFieldProps {
  label?: React.ReactNode;
  searchLoading?: boolean;
  onSearchTermChange?: (searchTerm: string) => void;
}

export interface EnhancedTableFiltersProps {
  filters?: EnhancedTableFilter[];
  onChange?: (filters: EnhancedTableSelectedFilter[]) => void;
}

export interface EnhancedTableFilter {
  name?: string;
  label?: string;
  default?: string | string[];
  multiple?: boolean;
  values?: EnhancedTableFilterValue[];
}

export interface EnhancedTableFilterValue {
  label: string;
  value: string;
}

export interface EnhancedTableSelectedFilter {
  name: string;
  value: string | string[];
}
