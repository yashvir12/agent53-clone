export interface TagItem {
  key: string;
  value: string;
}

export interface VpcInput {
  vpc_id: string;
  region: string;
}

export interface VpcOption {
  vpc_id: string;
  region: string;
  name: string;
}

export interface HostedZoneSummary {
  id: string;
  name: string;
  is_private: boolean;
  comment: string;
  created_by: string;
  record_count: number;
  created_at: string;
  updated_at: string;
}

export interface HostedZoneDetail extends HostedZoneSummary {
  name_servers: string[];
  tags: TagItem[];
  vpcs: VpcInput[];
}

export interface HostedZoneListResponse {
  items: HostedZoneSummary[];
  total: number;
  page: number;
  page_size: number;
}

export interface HostedZoneCreateRequest {
  name: string;
  comment?: string;
  is_private: boolean;
  vpc?: VpcInput | null;
  tags?: TagItem[];
}

export interface HostedZonePatchRequest {
  comment: string;
}

export type ZoneSortField =
  | "name"
  | "type"
  | "record_count"
  | "created_by"
  | "comment"
  | "id";

export type SortOrder = "asc" | "desc";

export interface ListHostedZonesParams {
  q?: string;
  type?: "public" | "private";
  name?: string;
  sort?: ZoneSortField;
  order?: SortOrder;
  page?: number;
  page_size?: number;
}
