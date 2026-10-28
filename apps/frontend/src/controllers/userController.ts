import { fetchApi } from '../utils/api';

export interface UserItem {
  id: number;
  email: string;
  nama: string;
  role: string;
  roles?: string[];
  prodiIds?: number[];
  isActive: boolean;
  isGlobalScope?: boolean;
  mustChangePassword?: boolean;
  invitationStatus?: string;
  invitationSentAt?: string;
  invitationAcceptedAt?: string;
  createdAt: string;
}

export interface UserListResponse {
  data: UserItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface InvitationJobResponse {
  id: string;
  total: number;
  processed: number;
  success: number;
  failed: number;
  errors: string[];
  status: 'queued' | 'processing' | 'completed' | 'failed';
  startedAt: string;
  completedAt?: string;
}

export const userController = {
  async getAll(
    page = 1,
    limit = 10,
    search = '',
    filterRole?: string,
    filterStatus?: string,
    filterInvitationStatus?: string,
    sortBy?: string,
    sortOrder?: 'asc' | 'desc',
  ): Promise<UserListResponse> {
    const params = new URLSearchParams();
    params.append('page', String(page));
    params.append('limit', String(limit));
    if (search) params.append('search', search);
    if (filterRole) params.append('filterRole', filterRole);
    if (filterStatus) params.append('filterStatus', filterStatus);
    if (filterInvitationStatus) params.append('filterInvitationStatus', filterInvitationStatus);
    if (sortBy) params.append('sortBy', sortBy);
    if (sortOrder) params.append('sortOrder', sortOrder);
    return fetchApi<UserListResponse>(`/users?${params.toString()}`);
  },

  async createUser(data: {
    email: string;
    nama: string;
    password: string;
    role?: string;
    roles?: string[];
    prodiIds?: number[];
  }): Promise<UserItem> {
    return fetchApi<UserItem>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async toggleActive(id: number): Promise<{ message: string; user: UserItem }> {
    return fetchApi<{ message: string; user: UserItem }>(`/users/${id}/activate`, {
      method: 'PUT',
    });
  },

  async forcePasswordChange(id: number, mustChangePassword = true): Promise<{ message: string; user: UserItem }> {
    return fetchApi<{ message: string; user: UserItem }>(`/users/${id}/force-password-change`, {
      method: 'PUT',
      body: JSON.stringify({ mustChangePassword }),
    });
  },

  async updateRole(id: number, role: string): Promise<{ message: string; user: UserItem }> {
    return fetchApi<{ message: string; user: UserItem }>(`/users/${id}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role }),
    });
  },

  async updateRoles(id: number, roles: string[]): Promise<{ message: string; roles: string[] }> {
    return fetchApi<{ message: string; roles: string[] }>(`/users/${id}/roles`, {
      method: 'PUT',
      body: JSON.stringify({ roles }),
    });
  },

  async updateProdiScope(id: number, prodiIds: number[]): Promise<{ message: string; user: UserItem }> {
    return fetchApi<{ message: string; user: UserItem }>(`/users/${id}/prodi-scope`, {
      method: 'PUT',
      body: JSON.stringify({ prodiIds }),
    });
  },

  async updateProfile(
    namaOrOptions:
      | string
      | { nama?: string; password?: string; currentPassword?: string; theme?: string; avatar?: string },
    password?: string,
    currentPassword?: string,
    theme?: string,
    avatar?: string,
  ): Promise<{ message: string; user: Record<string, unknown>; error?: string }> {
    let payload: Record<string, unknown> = {};

    if (typeof namaOrOptions === 'object' && namaOrOptions !== null) {
      payload = { ...namaOrOptions };
    } else {
      if (namaOrOptions) payload.nama = namaOrOptions;
      if (password) {
        payload.password = password;
        payload.currentPassword = currentPassword;
      }
      if (theme) payload.theme = theme;
      if (avatar) payload.avatar = avatar;
    }

    return fetchApi<{ message: string; user: Record<string, unknown>; error?: string }>('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async resetPassword(id: number, password: string): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/users/${id}/reset-password`, {
      method: 'PUT',
      body: JSON.stringify({ password }),
    });
  },

  async generateAccounts(
    targetType: 'mahasiswa' | 'dosen',
    ids: number[],
  ): Promise<{ successCount: number; errors: string[] }> {
    return fetchApi<{ successCount: number; errors: string[] }>('/users/generate-accounts', {
      method: 'POST',
      body: JSON.stringify({ targetType, ids }),
    });
  },

  async generateAccountsAsync(
    targetType: 'mahasiswa' | 'dosen',
    ids: number[],
  ): Promise<{ status: string; message: string }> {
    return fetchApi<{ status: string; message: string }>('/users/generate-accounts-async', {
      method: 'POST',
      body: JSON.stringify({ targetType, ids }),
    });
  },

  async getQuickMenu(): Promise<{ quickMenu: string[] }> {
    return fetchApi<{ quickMenu: string[] }>('/users/quick-menu');
  },

  async updateQuickMenu(quickMenu: string[]): Promise<{ message: string; quickMenu: string[] }> {
    return fetchApi<{ message: string; quickMenu: string[] }>('/users/quick-menu', {
      method: 'PUT',
      body: JSON.stringify({ quickMenu }),
    });
  },

  async impersonate(userId: number): Promise<{ message: string; user: Record<string, unknown>; token: string }> {
    return fetchApi<{ message: string; user: Record<string, unknown>; token: string }>('/auth/impersonate', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  async stopImpersonate(): Promise<{ message: string; user: Record<string, unknown>; token: string }> {
    return fetchApi<{ message: string; user: Record<string, unknown>; token: string }>('/auth/impersonate/stop', {
      method: 'POST',
    });
  },

  async sendBatchInvitations(data: {
    userIds?: number[];
    filterRole?: string;
    filterInvitationStatus?: string;
    search?: string;
  }): Promise<{ jobId: string; totalQueued: number; message: string }> {
    return fetchApi<{ jobId: string; totalQueued: number; message: string }>('/users/invitations/send-batch', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async sendSingleInvitation(userId: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/users/${userId}/send-invitation`, {
      method: 'POST',
    });
  },

  async getInvitationJobStatus(jobId: string): Promise<InvitationJobResponse> {
    return fetchApi<InvitationJobResponse>(`/users/invitations/jobs/${jobId}`);
  },
};
