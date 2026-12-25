/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

'use client';

import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookImage,
  Cast,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CirclePause,
  Clapperboard,
  CloudDownload,
  Copy,
  Download,
  Ellipsis,
  Eraser,
  ExternalLink,
  EyeOff,
  FileCode,
  FileDown,
  FileUp,
  Film,
  Library,
  ListOrdered,
  LoaderCircle,
  Mail,
  MessageSquarePlus,
  Monitor,
  Music,
  Palette,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  ScrollText,
  Search,
  SearchX,
  Server,
  ShieldBan,
  Smartphone,
  Tablet,
  Tags,
  Trash2,
  Tv,
  Upload,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import {
  AdminConfig,
  AdminConfigResult,
  OpenListExtraSource,
} from '@/lib/admin.types';
import { getAdminVideoSources } from '@/lib/admin-video-sources';
import { resolveAnimeScheduleDataSourceSetting } from '@/lib/anime-schedule-source';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { BookSource } from '@/lib/book.types';
import {
  ALL_FEATURE_PERMISSION_KEYS,
  FEATURE_PERMISSION_OPTIONS,
} from '@/lib/feature-permissions';
import { MAIN_SOURCE_NAME } from '@/lib/openlist-sources';
import { isTVBoxBridgeSource } from '@/lib/tvbox-bridge.shared';
import { MovieRequest } from '@/lib/types';
import { getWebSearchProvider } from '@/lib/web-search-config';
import { useBangumiProxyScript } from '@/hooks/useBangumiProxyScript';

import {
  AdminFrame,
  AdminHead,
  AdminList,
  useAdminSection,
} from '@/components/admin/frame';
import {
  AgreeSheet,
  CATEGORY_TYPES,
  CategorySheet,
  LIVE_MODES,
  LiveSheet,
  WEB_LIVE_PLATFORMS,
  WebLiveSheet,
} from '@/components/admin/ListPanels';
import {
  type DiskCheck,
  type DiskDraft,
  type DiskKey,
  DiskFold,
  NET_DISKS,
  NetDiskGuide,
} from '@/components/admin/NetDisks';
import OpenListVideos from '@/components/admin/openlist-videos';
import {
  Agree,
  Cols,
  Detail,
  HOST_HINT,
  More,
  okToSave,
  Pick,
  Row,
  RowsSkel,
  Secret,
  sendJson,
  Steps,
  TestRow,
  Unit,
  useChecks,
  useDraft,
  useEditing,
  useTask,
  useTest,
  whenText,
} from '@/components/admin/service';
import {
  Grip,
  postAdmin,
  RowMenu,
  RowSw,
  SortTbl,
  useAdminRows,
  useOrder,
} from '@/components/admin/source-kit';
import { useSourceCheck } from '@/components/admin/useSourceCheck';
import {
  CheckSheet,
  SourceSheet,
  SpecialSheet,
  WeightSheet,
} from '@/components/admin/VideoSourcePanels';
import AnimeSubscriptionComponent from '@/components/AnimeSubscriptionComponent';
import DataMigration from '@/components/DataMigration';
import MangaSourceManagerPanel from '@/components/manga/MangaSourceManagerPanel';
import OpenListPathInput, {
  openListLabel,
} from '@/components/OpenListPathInput';
import PageLayout from '@/components/PageLayout';
import TVBoxBridgeAdminComponent from '@/components/TVBoxBridgeAdminComponent';
import {
  Area,
  askBox,
  Badge,
  Bar,
  Btn,
  Chip,
  confirmBox,
  Empty,
  Field,
  Fold,
  Li,
  List,
  Note,
  Opts,
  Pic,
  Range,
  SaveBar,
  ScrollRow,
  Sec,
  Sel,
  Sheet,
  Split,
  Sw,
  Tabs,
  Tbl,
  toast,
} from '@/components/ui';

// 统一按钮样式系统
const buttonStyles = {
  // 主要操作按钮（蓝色）- 用于配置、设置、确认等
  primary:
    'px-3 py-1.5 text-sm font-medium bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-lg transition-colors',
  // 成功操作按钮（绿色）- 用于添加、启用、保存等
  success:
    'px-3 py-1.5 text-sm font-medium bg-green-600 hover:bg-green-700 dark:bg-green-600 dark:hover:bg-green-700 text-white rounded-lg transition-colors',
  // 危险操作按钮（红色）- 用于删除、禁用、重置等
  danger:
    'px-3 py-1.5 text-sm font-medium bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700 text-white rounded-lg transition-colors',
  // 次要操作按钮（灰色）- 用于取消、关闭等
  secondary:
    'px-3 py-1.5 text-sm font-medium bg-gray-600 hover:bg-gray-700 dark:bg-gray-600 dark:hover:bg-gray-700 text-white rounded-lg transition-colors',
  // 警告操作按钮（黄色）- 用于批量禁用等
  warning:
    'px-3 py-1.5 text-sm font-medium bg-yellow-600 hover:bg-yellow-700 dark:bg-yellow-600 dark:hover:bg-yellow-700 text-white rounded-lg transition-colors',
  // 小尺寸主要按钮
  primarySmall:
    'px-2 py-1 text-xs font-medium bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-md transition-colors',
  // 小尺寸成功按钮
  successSmall:
    'px-2 py-1 text-xs font-medium bg-green-600 hover:bg-green-700 dark:bg-green-600 dark:hover:bg-green-700 text-white rounded-md transition-colors',
  // 小尺寸危险按钮
  dangerSmall:
    'px-2 py-1 text-xs font-medium bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700 text-white rounded-md transition-colors',
  // 小尺寸次要按钮
  secondarySmall:
    'px-2 py-1 text-xs font-medium bg-gray-600 hover:bg-gray-700 dark:bg-gray-600 dark:hover:bg-gray-700 text-white rounded-md transition-colors',
  // 小尺寸警告按钮
  warningSmall:
    'px-2 py-1 text-xs font-medium bg-yellow-600 hover:bg-yellow-700 dark:bg-yellow-600 dark:hover:bg-yellow-700 text-white rounded-md transition-colors',
  // 圆角小按钮（用于表格操作）
  roundedPrimary:
    'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 hover:bg-blue-200 dark:bg-blue-900/40 dark:hover:bg-blue-900/60 dark:text-blue-200 transition-colors',
  roundedSuccess:
    'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-green-100 text-green-800 hover:bg-green-200 dark:bg-green-900/40 dark:hover:bg-green-900/60 dark:text-green-200 transition-colors',
  roundedDanger:
    'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-red-100 text-red-800 hover:bg-red-200 dark:bg-red-900/40 dark:hover:bg-red-900/60 dark:text-red-200 transition-colors',
  roundedSecondary:
    'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800 hover:bg-gray-200 dark:bg-gray-700/40 dark:hover:bg-gray-700/60 dark:text-gray-200 transition-colors',
  roundedWarning:
    'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800 hover:bg-yellow-200 dark:bg-yellow-900/40 dark:hover:bg-yellow-900/60 dark:text-yellow-200 transition-colors',
  roundedPurple:
    'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800 hover:bg-purple-200 dark:bg-purple-900/40 dark:hover:bg-purple-900/60 dark:text-purple-200 transition-colors',
  // 禁用状态
  disabled:
    'px-3 py-1.5 text-sm font-medium bg-gray-400 dark:bg-gray-600 cursor-not-allowed text-white rounded-lg transition-colors',
  disabledSmall:
    'px-2 py-1 text-xs font-medium bg-gray-400 dark:bg-gray-600 cursor-not-allowed text-white rounded-md transition-colors',
  // 开关按钮样式
  toggleOn: 'bg-green-600 dark:bg-green-600',
  toggleOff: 'bg-gray-500 dark:bg-gray-500',
  toggleThumb: 'bg-white',
  toggleThumbOn: 'translate-x-6',
  toggleThumbOff: 'translate-x-1',
  // 快速操作按钮样式
  quickAction:
    'px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-400 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-md transition-colors',
};

const DEFAULT_GROUP_PERMISSIONS = [...ALL_FEATURE_PERMISSION_KEYS];

/** 用户及用户组共用同一份可用视频源列表。 */
const getPermissionSourceOptions = (config: AdminConfig | null) =>
  getAdminVideoSources(config).filter(
    (source) =>
      !isTVBoxBridgeSource(source.key) || config?.TVBoxBridgeConfig?.Enabled
  );

// 通用弹窗组件
interface AlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'success' | 'error' | 'warning';
  title: string;
  message?: string;
  timer?: number;
  showConfirm?: boolean;
  onConfirm?: () => void;
}

const AlertModal = ({
  isOpen,
  onClose,
  type,
  title,
  message,
  timer,
  showConfirm = false,
  onConfirm,
}: AlertModalProps) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIsVisible(true);
      if (timer) {
        setTimeout(() => {
          onClose();
        }, timer);
      }
    } else {
      setIsVisible(false);
    }
  }, [isOpen, timer, onClose]);

  if (!isOpen) return null;

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle className='w-8 h-8 text-green-500' />;
      case 'error':
        return <AlertCircle className='w-8 h-8 text-red-500' />;
      case 'warning':
        return <AlertTriangle className='w-8 h-8 text-yellow-500' />;
      default:
        return null;
    }
  };

  const getBgColor = () => {
    switch (type) {
      case 'success':
        return 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800';
      case 'error':
        return 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800';
      case 'warning':
        return 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800';
      default:
        return 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800';
    }
  };

  return createPortal(
    <div
      className={`fixed inset-0 bg-black bg-opacity-50 z-[10050] flex items-center justify-center p-4 transition-opacity duration-200 ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div
        className={`bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-sm w-full border ${getBgColor()} transition-all duration-200 ${
          isVisible ? 'scale-100' : 'scale-95'
        }`}
      >
        <div className='p-6 text-center'>
          <div className='flex justify-center mb-4'>{getIcon()}</div>

          <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2'>
            {title}
          </h3>

          {message && (
            <p className='text-gray-600 dark:text-gray-400 mb-4'>{message}</p>
          )}

          {showConfirm ? (
            onConfirm ? (
              // 确认操作：显示取消和确定按钮
              <div className='flex gap-3 justify-center'>
                <button
                  onClick={() => {
                    onClose();
                  }}
                  className={buttonStyles.secondary}
                >
                  取消
                </button>
                <button
                  onClick={() => {
                    if (onConfirm) onConfirm();
                    // 不要在这里调用onClose，让onConfirm自己决定何时关闭
                  }}
                  className={buttonStyles.danger}
                >
                  确定
                </button>
              </div>
            ) : (
              // 普通提示：只显示确定按钮
              <button onClick={onClose} className={buttonStyles.primary}>
                确定
              </button>
            )
          ) : timer ? null : (
            // 既没有确认框、也没有自动关闭定时器时兜底一个关闭按钮，
            // 否则这类提示弹窗没有任何关闭途径（点背景也不关）。
            <button onClick={onClose} className={buttonStyles.primary}>
              确定
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

// 弹窗状态管理
const useAlertModal = () => {
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning';
    title: string;
    message?: string;
    timer?: number;
    showConfirm?: boolean;
    onConfirm?: () => void;
  }>({
    isOpen: false,
    type: 'success',
    title: '',
  });

  const showAlert = (config: Omit<typeof alertModal, 'isOpen'>) => {
    setAlertModal({ ...config, isOpen: true });
  };

  const hideAlert = () => {
    setAlertModal((prev) => ({ ...prev, isOpen: false }));
  };

  return { alertModal, showAlert, hideAlert };
};

// 统一弹窗方法（必须在首次使用前定义）
const showError = (message: string, showAlert?: (config: any) => void) => {
  if (showAlert) {
    showAlert({ type: 'error', title: '错误', message, showConfirm: true });
  } else {
    console.error(message);
  }
};

const showSuccess = (message: string, showAlert?: (config: any) => void) => {
  if (showAlert) {
    showAlert({ type: 'success', title: '成功', message, timer: 2000 });
  } else {
    console.log(message);
  }
};

// 通用加载状态管理系统
interface LoadingState {
  [key: string]: boolean;
}

const useLoadingState = () => {
  const [loadingStates, setLoadingStates] = useState<LoadingState>({});

  const setLoading = (key: string, loading: boolean) => {
    setLoadingStates((prev) => ({ ...prev, [key]: loading }));
  };

  const isLoading = (key: string) => loadingStates[key] || false;

  const withLoading = async (
    key: string,
    operation: () => Promise<any>
  ): Promise<any> => {
    setLoading(key, true);
    try {
      const result = await operation();
      return result;
    } finally {
      setLoading(key, false);
    }
  };

  return { loadingStates, setLoading, isLoading, withLoading };
};

interface StandaloneSourceScript {
  id: string;
  key: string;
  name: string;
  description?: string;
  enabled: boolean;
  version: string;
  code: string;
  createdAt: number;
  updatedAt: number;
}

// 新增站点配置类型
interface SiteConfig {
  SiteName: string;
  Announcement: string;
  AnnouncementDisplayMode?: 'once' | 'every';
  SearchDownstreamMaxPage: number;
  SiteInterfaceCacheTime: number;
  DoubanProxyType: string;
  DoubanProxy: string;
  DoubanImageProxyType: string;
  DoubanImageProxy: string;
  DisableYellowFilter: boolean;
  FluidSearch: boolean;
  DanmakuSourceType?: 'builtin' | 'custom';
  DanmakuApiBase: string;
  DanmakuApiToken: string;
  DanmakuAutoLoadDefault?: boolean;
  TMDBApiKey?: string;
  TMDBProxy?: string;
  TMDBReverseProxy?: string;
  TMDBImageBaseUrl?: string;
  BangumiDataSource?:
    | 'direct'
    | 'server-proxy'
    | 'custom-baseurl'
    | 'sakura';
  BangumiCustomBaseUrl?: string;
  BangumiCustomImageBaseUrl?: string;
  BangumiApiBaseUrl?: string;
  BangumiImageBaseUrl?: string;
  BangumiProxy?: string;
  AnimeScheduleDataSource?: AdminConfig['SiteConfig']['AnimeScheduleDataSource'];
  LiveChartProxy?: string;
  BannerDataSource?: string;
  RecommendationDataSource?: string;
  LocalSettingsSyncMode?: 'off' | 'manual' | 'auto';
  PansouApiUrl?: string;
  PansouUsername?: string;
  PansouPassword?: string;
  PansouKeywordBlocklist?: string;
  MagnetProxy?: string;
  MagnetMikanReverseProxy?: string;
  MagnetDmhyReverseProxy?: string;
  MagnetAcgripReverseProxy?: string;
  MagnetNyaaReverseProxy?: string;
  EnableComments: boolean;
  EnableRegistration?: boolean;
  RequireRegistrationInviteCode?: boolean;
  RegistrationInviteCode?: string;
  RegistrationRequireTurnstile?: boolean;
  LoginRequireTurnstile?: boolean;
  TurnstileSiteKey?: string;
  TurnstileSecretKey?: string;
  DefaultUserTags?: string[];
  EnableOIDCLogin?: boolean;
  EnableOIDCRegistration?: boolean;
  OIDCIssuer?: string;
  OIDCAuthorizationEndpoint?: string;
  OIDCTokenEndpoint?: string;
  OIDCUserInfoEndpoint?: string;
  OIDCClientId?: string;
  OIDCClientSecret?: string;
  OIDCButtonText?: string;
  AnalyticsEnabled?: boolean;
  AnalyticsProvider?: 'umami' | 'google' | 'clarity' | 'custom';
  AnalyticsScriptUrl?: string;
  AnalyticsWebsiteId?: string;
  AnalyticsCustomScript?: string;
}

// 视频源数据类型
interface DataSource {
  name: string;
  key: string;
  api: string;
  detail?: string;
  disabled?: boolean;
  from: 'config' | 'custom';
  proxyMode?: boolean;
  weight?: number;
  special?: boolean;
}

// 直播源数据类型
interface LiveDataSource {
  name: string;
  key: string;
  url: string;
  ua?: string;
  epg?: string;
  channelNumber?: number;
  disabled?: boolean;
  from: 'config' | 'custom';
  proxyMode?: 'full' | 'm3u8-only' | 'direct'; // 代理模式
  tvbox?: NonNullable<AdminConfig['LiveConfig']>[number]['tvbox'];
}

// 自定义分类数据类型
type WebLiveRoom = NonNullable<AdminConfig['WebLiveConfig']>[number];

interface CustomCategory {
  name?: string;
  type: 'movie' | 'tv';
  query: string;
  disabled?: boolean;
  from: 'config' | 'custom';
}


// 用户配置组件
interface UserConfigProps {
  config: AdminConfig | null;
  role: 'owner' | 'admin' | null;
  refreshConfig: () => Promise<void>;
  usersV2: Array<{
    username: string;
    role: 'owner' | 'admin' | 'user';
    banned: boolean;
    tags?: string[];
    oidcSub?: string;
    enabledApis?: string[];
    created_at: number;
  }> | null;
  userPage: number;
  userTotalPages: number;
  userTotal: number;
  fetchUsersV2: (page: number, search?: string) => Promise<void>;
  userListLoading: boolean;
  userSearch: string;
  setUserSearch: (value: string) => void;
}

const UserConfig = ({
  config,
  role,
  refreshConfig,
  usersV2,
  userPage,
  userTotalPages,
  userTotal,
  fetchUsersV2,
  userListLoading,
  userSearch,
  setUserSearch,
}: UserConfigProps) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [showAddUserForm, setShowAddUserForm] = useState(false);
  const [showChangePasswordForm, setShowChangePasswordForm] = useState(false);
  const [showAddUserGroupForm, setShowAddUserGroupForm] = useState(false);
  const [showEditUserGroupForm, setShowEditUserGroupForm] = useState(false);
  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    userGroup: '', // 新增用户组字段
  });
  const [changePasswordUser, setChangePasswordUser] = useState({
    username: '',
    password: '',
  });
  const [newUserGroup, setNewUserGroup] = useState({
    name: '',
    enabledApis: [] as string[],
    permissions: [...DEFAULT_GROUP_PERMISSIONS] as string[],
  });
  const [editingUserGroup, setEditingUserGroup] = useState<{
    name: string;
    enabledApis: string[];
    permissions: string[];
  } | null>(null);
  const [showConfigureApisModal, setShowConfigureApisModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<{
    username: string;
    role: 'user' | 'admin' | 'owner';
    enabledApis?: string[];
    tags?: string[];
  } | null>(null);
  const [selectedApis, setSelectedApis] = useState<string[]>([]);
  const [showConfigureUserGroupModal, setShowConfigureUserGroupModal] =
    useState(false);
  const [selectedUserForGroup, setSelectedUserForGroup] = useState<{
    username: string;
    role: 'user' | 'admin' | 'owner';
    tags?: string[];
  } | null>(null);
  const [selectedUserGroups, setSelectedUserGroups] = useState<string[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const [showBatchUserGroupModal, setShowBatchUserGroupModal] = useState(false);
  const [selectedUserGroup, setSelectedUserGroup] = useState<string>('');
  const [showDeleteUserGroupModal, setShowDeleteUserGroupModal] =
    useState(false);
  const [deletingUserGroup, setDeletingUserGroup] = useState<{
    name: string;
    affectedUsers: Array<{
      username: string;
      role: 'user' | 'admin' | 'owner';
    }>;
  } | null>(null);
  const [showDeleteUserModal, setShowDeleteUserModal] = useState(false);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);
  const [showUserDevicesModal, setShowUserDevicesModal] = useState(false);
  const [selectedDeviceUsername, setSelectedDeviceUsername] = useState<
    string | null
  >(null);
  const [userDevices, setUserDevices] = useState<
    Array<{
      tokenId: string;
      deviceInfo: string;
      createdAt: number;
      lastUsed: number;
      expiresAt: number;
      isCurrent?: boolean;
    }>
  >([]);
  const [userDevicesLoading, setUserDevicesLoading] = useState(false);
  const [revokingUserDevice, setRevokingUserDevice] = useState<string | null>(
    null
  );
  const trimmedUserSearch = userSearch.trim();

  // 当前登录用户名
  const currentUsername = getAuthInfoFromBrowserCookie()?.username || null;

  // 查看用户设备弹窗打开时锁定背景滚动，避免滚动穿透
  useEffect(() => {
    if (!showUserDevicesModal) return;

    const scrollY = window.scrollY;
    const originalStyle = {
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
    };

    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.position = originalStyle.position;
      document.body.style.top = originalStyle.top;
      document.body.style.width = originalStyle.width;
      document.body.style.overflow = originalStyle.overflow;
      window.scrollTo(0, scrollY);
    };
  }, [showUserDevicesModal]);

  // 判断是否有旧版用户数据需要迁移
  const hasOldUserData =
    config?.UserConfig?.Users?.filter((u: any) => u.role !== 'owner').length ??
    0 > 0;

  // 使用新版本用户列表（如果可用且没有旧数据），否则使用配置中的用户列表
  const displayUsers: Array<{
    username: string;
    role: 'owner' | 'admin' | 'user';
    banned?: boolean;
    enabledApis?: string[];
    tags?: string[];
    created_at?: number;
    oidcSub?: string;
    mangaAdult?: boolean;
  }> = !hasOldUserData && usersV2 ? usersV2 : config?.UserConfig?.Users || [];

  // 使用 useMemo 计算全选状态，避免每次渲染都重新计算
  const selectAllUsers = useMemo(() => {
    const selectableUserCount =
      displayUsers?.filter(
        (user) =>
          role === 'owner' ||
          (role === 'admin' &&
            (user.role === 'user' || user.username === currentUsername))
      ).length || 0;
    return selectedUsers.size === selectableUserCount && selectedUsers.size > 0;
  }, [selectedUsers.size, displayUsers, role, currentUsername]);

  // 获取用户组列表
  const userGroups = config?.UserConfig?.Tags || [];

  // 处理用户组相关操作
  const handleUserGroupAction = async (
    action: 'add' | 'edit' | 'delete',
    groupName: string,
    enabledApis?: string[],
    permissions?: string[]
  ) => {
    return withLoading(`userGroup_${action}_${groupName}`, async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'userGroup',
            groupAction: action,
            groupName,
            enabledApis,
            permissions,
          }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        await refreshConfig();

        if (action === 'add') {
          setNewUserGroup({
            name: '',
            enabledApis: [],
            permissions: [...DEFAULT_GROUP_PERMISSIONS],
          });
          setShowAddUserGroupForm(false);
        } else if (action === 'edit') {
          setEditingUserGroup(null);
          setShowEditUserGroupForm(false);
        }

        showSuccess(
          action === 'add'
            ? '用户组添加成功'
            : action === 'edit'
            ? '用户组更新成功'
            : '用户组删除成功',
          showAlert
        );
      } catch (err) {
        showError(err instanceof Error ? err.message : '操作失败', showAlert);
        throw err;
      }
    });
  };

  const handleAddUserGroup = () => {
    if (!newUserGroup.name.trim()) return;
    handleUserGroupAction(
      'add',
      newUserGroup.name,
      newUserGroup.enabledApis,
      newUserGroup.permissions
    );
  };

  const handleEditUserGroup = () => {
    if (!editingUserGroup?.name.trim()) return;
    handleUserGroupAction(
      'edit',
      editingUserGroup.name,
      editingUserGroup.enabledApis,
      editingUserGroup.permissions
    );
  };

  const handleDeleteUserGroup = (groupName: string) => {
    // 计算会受影响的用户数量
    const affectedUsers =
      config?.UserConfig?.Users?.filter(
        (user) => user.tags && user.tags.includes(groupName)
      ) || [];

    setDeletingUserGroup({
      name: groupName,
      affectedUsers: affectedUsers.map((u) => ({
        username: u.username,
        role: u.role,
      })),
    });
    setShowDeleteUserGroupModal(true);
  };

  const handleConfirmDeleteUserGroup = async () => {
    if (!deletingUserGroup) return;

    try {
      await handleUserGroupAction('delete', deletingUserGroup.name);
      setShowDeleteUserGroupModal(false);
      setDeletingUserGroup(null);
    } catch (err) {
      // 错误处理已在 handleUserGroupAction 中处理
    }
  };

  const handleStartEditUserGroup = (group: {
    name: string;
    enabledApis: string[];
    permissions?: string[];
  }) => {
    setEditingUserGroup({
      ...group,
      permissions: group.permissions || [],
    });
    setShowEditUserGroupForm(true);
    setShowAddUserGroupForm(false);
  };

  // 为用户分配用户组
  const handleAssignUserGroup = async (
    username: string,
    userGroups: string[]
  ) => {
    return withLoading(`assignUserGroup_${username}`, async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetUsername: username,
            action: 'updateUserGroups',
            userGroups,
          }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        await refreshConfig();
        showSuccess('用户组分配成功', showAlert);
      } catch (err) {
        showError(err instanceof Error ? err.message : '操作失败', showAlert);
        throw err;
      }
    });
  };

  const handleBanUser = async (uname: string) => {
    await withLoading(`banUser_${uname}`, () => handleUserAction('ban', uname));
  };

  const handleUnbanUser = async (uname: string) => {
    await withLoading(`unbanUser_${uname}`, () =>
      handleUserAction('unban', uname)
    );
  };

  const handleSetAdmin = async (uname: string) => {
    await withLoading(`setAdmin_${uname}`, () =>
      handleUserAction('setAdmin', uname)
    );
  };

  const handleRemoveAdmin = async (uname: string) => {
    await withLoading(`removeAdmin_${uname}`, () =>
      handleUserAction('cancelAdmin', uname)
    );
  };

  const handleAddUser = async () => {
    if (!newUser.username || !newUser.password) return;
    await withLoading('addUser', async () => {
      await handleUserAction(
        'add',
        newUser.username,
        newUser.password,
        newUser.userGroup
      );
      setNewUser({ username: '', password: '', userGroup: '' });
      setShowAddUserForm(false);
    });
  };

  const handleChangePassword = async () => {
    if (!changePasswordUser.username || !changePasswordUser.password) return;
    await withLoading(
      `changePassword_${changePasswordUser.username}`,
      async () => {
        await handleUserAction(
          'changePassword',
          changePasswordUser.username,
          changePasswordUser.password
        );
        setChangePasswordUser({ username: '', password: '' });
        setShowChangePasswordForm(false);
      }
    );
  };

  const handleShowChangePasswordForm = (username: string) => {
    setChangePasswordUser({ username, password: '' });
    setShowChangePasswordForm(true);
    setShowAddUserForm(false); // 关闭添加用户表单
  };

  const handleDeleteUser = (username: string) => {
    setDeletingUser(username);
    setShowDeleteUserModal(true);
  };

  const getDeviceIcon = (deviceInfo: string) => {
    const info = deviceInfo.toLowerCase();

    if (
      info.includes('mobile') ||
      info.includes('iphone') ||
      info.includes('android')
    ) {
      return Smartphone;
    }

    if (info.includes('tablet') || info.includes('ipad')) {
      return Tablet;
    }

    return Monitor;
  };

  const handleViewUserDevices = async (username: string) => {
    setSelectedDeviceUsername(username);
    setShowUserDevicesModal(true);
    setUserDevices([]);
    setUserDevicesLoading(true);

    try {
      const params = new URLSearchParams({ username });
      const res = await fetch(`/api/admin/user-devices?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `获取设备失败: ${res.status}`);
      }

      const data = await res.json();
      setUserDevices(Array.isArray(data.devices) ? data.devices : []);
    } catch (err) {
      showError(err instanceof Error ? err.message : '获取设备失败', showAlert);
      setShowUserDevicesModal(false);
      setSelectedDeviceUsername(null);
    } finally {
      setUserDevicesLoading(false);
    }
  };

  const handleRevokeUserDevice = async (tokenId: string) => {
    if (!selectedDeviceUsername) return;

    setRevokingUserDevice(tokenId);
    try {
      const res = await fetch('/api/admin/user-devices', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: selectedDeviceUsername,
          tokenId,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `登出设备失败: ${res.status}`);
      }

      setUserDevices((prev) =>
        prev.filter((device) => device.tokenId !== tokenId)
      );
      showSuccess('设备已登出', showAlert);
    } catch (err) {
      showError(err instanceof Error ? err.message : '登出设备失败', showAlert);
    } finally {
      setRevokingUserDevice(null);
    }
  };

  const handleConfigureUserApis = (user: {
    username: string;
    role: 'user' | 'admin' | 'owner';
    enabledApis?: string[];
  }) => {
    setSelectedUser(user);
    setSelectedApis(user.enabledApis || []);
    setShowConfigureApisModal(true);
  };

  const handleConfigureUserGroup = (user: {
    username: string;
    role: 'user' | 'admin' | 'owner';
    tags?: string[];
  }) => {
    setSelectedUserForGroup(user);
    setSelectedUserGroups(user.tags || []);
    setShowConfigureUserGroupModal(true);
  };

  const handleSaveUserGroups = async () => {
    if (!selectedUserForGroup) return;

    await withLoading(
      `saveUserGroups_${selectedUserForGroup.username}`,
      async () => {
        try {
          await handleAssignUserGroup(
            selectedUserForGroup.username,
            selectedUserGroups
          );
          setShowConfigureUserGroupModal(false);
          setSelectedUserForGroup(null);
          setSelectedUserGroups([]);
        } catch (err) {
          // 错误处理已在 handleAssignUserGroup 中处理
        }
      }
    );
  };

  // 处理用户选择
  const handleSelectUser = useCallback((username: string, checked: boolean) => {
    setSelectedUsers((prev) => {
      const newSelectedUsers = new Set(prev);
      if (checked) {
        newSelectedUsers.add(username);
      } else {
        newSelectedUsers.delete(username);
      }
      return newSelectedUsers;
    });
  }, []);

  const handleSelectAllUsers = useCallback(
    (checked: boolean) => {
      if (checked) {
        // 只选择自己有权限操作的用户
        const selectableUsernames =
          displayUsers
            ?.filter(
              (user) =>
                role === 'owner' ||
                (role === 'admin' &&
                  (user.role === 'user' || user.username === currentUsername))
            )
            .map((u) => u.username) || [];
        setSelectedUsers(new Set(selectableUsernames));
      } else {
        setSelectedUsers(new Set());
      }
    },
    [displayUsers, role, currentUsername]
  );

  // 批量设置用户组
  const handleBatchSetUserGroup = async (userGroup: string) => {
    if (selectedUsers.size === 0) return;

    await withLoading('batchSetUserGroup', async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'batchUpdateUserGroups',
            usernames: Array.from(selectedUsers),
            userGroups: userGroup === '' ? [] : [userGroup],
          }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        const userCount = selectedUsers.size;
        setSelectedUsers(new Set());
        setShowBatchUserGroupModal(false);
        setSelectedUserGroup('');
        showSuccess(
          `已为 ${userCount} 个用户设置用户组: ${userGroup}`,
          showAlert
        );

        // 刷新配置
        await refreshConfig();
      } catch (err) {
        showError('批量设置用户组失败', showAlert);
        throw err;
      }
    });
  };

  // 提取URL域名的辅助函数
  const extractDomain = (url: string): string => {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname;
    } catch {
      // 如果URL格式不正确，返回原字符串
      return url;
    }
  };

  const handleSaveUserApis = async () => {
    if (!selectedUser) return;

    await withLoading(`saveUserApis_${selectedUser.username}`, async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetUsername: selectedUser.username,
            action: 'updateUserApis',
            enabledApis: selectedApis,
          }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        // 成功后刷新配置
        await refreshConfig();
        setShowConfigureApisModal(false);
        setSelectedUser(null);
        setSelectedApis([]);
      } catch (err) {
        showError(err instanceof Error ? err.message : '操作失败', showAlert);
        throw err;
      }
    });
  };

  const handleSetMangaAdult = async (username: string, allowed: boolean) => {
    await withLoading(`setMangaAdult_${username}`, () =>
      handleUserAction('setMangaAdult', username, undefined, undefined, {
        allowed,
      })
    );
  };

  // 通用请求函数
  const handleUserAction = async (
    action:
      | 'add'
      | 'ban'
      | 'unban'
      | 'setAdmin'
      | 'cancelAdmin'
      | 'changePassword'
      | 'deleteUser'
      | 'setMangaAdult',
    targetUsername: string,
    targetPassword?: string,
    userGroup?: string,
    extraBody?: Record<string, unknown>
  ) => {
    try {
      const res = await fetch('/api/admin/user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUsername,
          ...(targetPassword ? { targetPassword } : {}),
          ...(userGroup ? { userGroup } : {}),
          ...extraBody,
          action,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `操作失败: ${res.status}`);
      }

      // 成功后刷新配置和用户列表（refreshConfig 已经是 refreshConfigAndUsers）
      await refreshConfig();
    } catch (err) {
      showError(err instanceof Error ? err.message : '操作失败', showAlert);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;

    await withLoading(`deleteUser_${deletingUser}`, async () => {
      try {
        await handleUserAction('deleteUser', deletingUser);
        setShowDeleteUserModal(false);
        setDeletingUser(null);
      } catch (err) {
        // 错误处理已在 handleUserAction 中处理
      }
    });
  };

  if (!config) {
    return (
      <div className='text-center text-gray-500 dark:text-gray-400'>
        加载中...
      </div>
    );
  }

  return (
    <div className='space-y-6'>
      {/* 用户统计 */}
      <div>
        <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300 mb-3'>
          用户统计
        </h4>
        <div className='p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800'>
          <div className='text-2xl font-bold text-green-800 dark:text-green-300'>
            {!hasOldUserData && usersV2 ? userTotal : displayUsers.length}
          </div>
          <div className='text-sm text-green-600 dark:text-green-400'>
            总用户数
          </div>
        </div>

        {/* 数据迁移提示 */}
        {config.UserConfig.Users &&
          config.UserConfig.Users.filter((u) => u.role !== 'owner').length >
            0 && (
            <div className='mt-4 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 dark:border-yellow-800'>
              <div className='flex items-start justify-between'>
                <div className='flex-1'>
                  <h5 className='text-sm font-medium text-yellow-800 dark:text-yellow-300 mb-1'>
                    检测到旧版用户数据
                  </h5>
                  <p className='text-xs text-yellow-600 dark:text-yellow-400'>
                    建议迁移到新的用户存储结构，以获得更好的性能和安全性。迁移后用户密码将使用SHA256加密。
                  </p>
                </div>
                <button
                  onClick={() => {
                    showAlert({
                      type: 'warning',
                      title: '确认迁移用户数据',
                      message:
                        '迁移过程中请勿关闭页面。迁移完成后，所有用户密码将使用SHA256加密存储。',
                      showConfirm: true,
                      onConfirm: async () => {
                        hideAlert();
                        await withLoading('migrateUsers', async () => {
                          try {
                            const response = await fetch(
                              '/api/admin/migrate-users',
                              {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                },
                              }
                            );

                            if (!response.ok) {
                              const errorData = await response.json();
                              throw new Error(errorData.error || '迁移失败');
                            }

                            showAlert({
                              type: 'success',
                              title: '用户数据迁移成功',
                              message: '所有用户已迁移到新的存储结构',
                              timer: 2000,
                            });
                            await refreshConfig();
                          } catch (error: any) {
                            console.error('迁移用户数据失败:', error);
                            showAlert({
                              type: 'error',
                              title: '迁移失败',
                              message:
                                error.message || '迁移用户数据时发生错误',
                            });
                          }
                        });
                      },
                    });
                  }}
                  disabled={isLoading('migrateUsers')}
                  className={`ml-4 ${buttonStyles.warning} ${
                    isLoading('migrateUsers')
                      ? 'opacity-50 cursor-not-allowed'
                      : ''
                  }`}
                >
                  {isLoading('migrateUsers') ? '迁移中...' : '立即迁移'}
                </button>
              </div>
            </div>
          )}
      </div>

      {/* 用户组管理 */}
      <div>
        <div className='flex items-center justify-between mb-3'>
          <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
            用户组管理
          </h4>
          <button
            onClick={() => {
              setShowAddUserGroupForm(!showAddUserGroupForm);
              if (showEditUserGroupForm) {
                setShowEditUserGroupForm(false);
                setEditingUserGroup(null);
              }
            }}
            className={
              showAddUserGroupForm
                ? buttonStyles.secondary
                : buttonStyles.primary
            }
          >
            {showAddUserGroupForm ? '取消' : '添加用户组'}
          </button>
        </div>

        {/* 用户组列表 */}
        <div className='border border-gray-200 dark:border-gray-700 rounded-lg max-h-[20rem] overflow-y-auto overflow-x-auto relative'>
          <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
            <thead className='bg-gray-50 dark:bg-gray-900 sticky top-0 z-10'>
              <tr>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  用户组名称
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  可用视频源
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  功能权限
                </th>
                <th className='px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  操作
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
              {userGroups.map((group) => (
                <tr
                  key={group.name}
                  className='hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors'
                >
                  <td className='px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100'>
                    {group.name}
                  </td>
                  <td className='px-6 py-4 whitespace-nowrap'>
                    <div className='flex items-center space-x-2'>
                      <span className='text-sm text-gray-900 dark:text-gray-100'>
                        {group.enabledApis && group.enabledApis.length > 0
                          ? `${group.enabledApis.length} 个源`
                          : '无限制'}
                      </span>
                    </div>
                  </td>
                  <td className='px-6 py-4 whitespace-nowrap'>
                    <span className='text-sm text-gray-900 dark:text-gray-100'>
                      {group.permissions && group.permissions.length > 0
                        ? `${group.permissions.length} 项`
                        : '无'}
                    </span>
                  </td>
                  <td className='px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2'>
                    <button
                      onClick={() => handleStartEditUserGroup(group)}
                      disabled={isLoading(`userGroup_edit_${group.name}`)}
                      className={`${buttonStyles.roundedPrimary} ${
                        isLoading(`userGroup_edit_${group.name}`)
                          ? 'opacity-50 cursor-not-allowed'
                          : ''
                      }`}
                    >
                      编辑
                    </button>
                    <button
                      onClick={() => handleDeleteUserGroup(group.name)}
                      className={buttonStyles.roundedDanger}
                    >
                      删除
                    </button>
                  </td>
                </tr>
              ))}
              {userGroups.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className='px-6 py-8 text-center text-sm text-gray-500 dark:text-gray-400'
                  >
                    暂无用户组，请添加用户组来管理用户权限
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 用户列表 */}
      <div>
        <div className='mb-3 space-y-3'>
          <div className='flex items-center justify-between gap-3'>
            <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              用户列表
            </h4>
            <button
              onClick={() => {
                setShowAddUserForm(!showAddUserForm);
                if (showChangePasswordForm) {
                  setShowChangePasswordForm(false);
                  setChangePasswordUser({ username: '', password: '' });
                }
              }}
              className={
                showAddUserForm ? buttonStyles.secondary : buttonStyles.success
              }
            >
              {showAddUserForm ? '取消' : '添加用户'}
            </button>
          </div>
          <div className='flex w-full flex-wrap items-center justify-end gap-2'>
            {!hasOldUserData && usersV2 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSelectedUsers(new Set());
                  fetchUsersV2(1, trimmedUserSearch);
                }}
                className='ml-auto flex min-w-0 items-center gap-2'
              >
                <div className='relative w-44 sm:w-56'>
                  <Search className='absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400' />
                  <input
                    type='text'
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder='按用户名搜索'
                    className='w-full pl-9 pr-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                  />
                </div>
                {trimmedUserSearch && (
                  <button
                    type='button'
                    onClick={() => {
                      setUserSearch('');
                      setSelectedUsers(new Set());
                      fetchUsersV2(1, '');
                    }}
                    disabled={userListLoading}
                    aria-label='清空搜索'
                    title='清空'
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      userListLoading
                        ? 'bg-gray-400 dark:bg-gray-600 cursor-not-allowed text-white'
                        : 'bg-gray-600 hover:bg-gray-700 dark:bg-gray-600 dark:hover:bg-gray-700 text-white'
                    }`}
                  >
                    <X className='h-4 w-4' />
                  </button>
                )}
                <button
                  type='submit'
                  disabled={userListLoading}
                  aria-label='搜索用户'
                  title='搜索'
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    userListLoading
                      ? 'bg-gray-400 dark:bg-gray-600 cursor-not-allowed text-white'
                      : 'bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white'
                  }`}
                >
                  <Search className='h-4 w-4' />
                </button>
              </form>
            )}
            {/* 批量操作按钮 */}
            {selectedUsers.size > 0 && (
              <>
                <div className='flex flex-col gap-2 sm:flex-row sm:items-center sm:space-x-3'>
                  <span className='text-sm text-gray-600 dark:text-gray-400'>
                    已选择 {selectedUsers.size} 个用户
                  </span>
                  <button
                    onClick={() => setShowBatchUserGroupModal(true)}
                    className={buttonStyles.primary}
                  >
                    批量设置用户组
                  </button>
                </div>
                <div className='hidden sm:block w-px h-6 bg-gray-300 dark:bg-gray-600'></div>
              </>
            )}
          </div>
        </div>

        {/* 添加用户表单 */}
        {showAddUserForm && (
          <div className='mb-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700'>
            <div className='space-y-4'>
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
                <input
                  type='text'
                  placeholder='用户名'
                  value={newUser.username}
                  onChange={(e) =>
                    setNewUser((prev) => ({
                      ...prev,
                      username: e.target.value,
                    }))
                  }
                  className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
                />
                <input
                  type='password'
                  placeholder='密码'
                  value={newUser.password}
                  onChange={(e) =>
                    setNewUser((prev) => ({
                      ...prev,
                      password: e.target.value,
                    }))
                  }
                  className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
                />
              </div>
              <div>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  用户组（可选）
                </label>
                <select
                  value={newUser.userGroup}
                  onChange={(e) =>
                    setNewUser((prev) => ({
                      ...prev,
                      userGroup: e.target.value,
                    }))
                  }
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
                >
                  <option value=''>无用户组（无限制）</option>
                  {userGroups.map((group) => (
                    <option key={group.name} value={group.name}>
                      {group.name} (
                      {group.enabledApis && group.enabledApis.length > 0
                        ? `${group.enabledApis.length} 个源`
                        : '无限制'}
                      )
                    </option>
                  ))}
                </select>
              </div>
              <div className='flex justify-end'>
                <button
                  onClick={handleAddUser}
                  disabled={
                    !newUser.username ||
                    !newUser.password ||
                    isLoading('addUser')
                  }
                  className={
                    !newUser.username ||
                    !newUser.password ||
                    isLoading('addUser')
                      ? buttonStyles.disabled
                      : buttonStyles.success
                  }
                >
                  {isLoading('addUser') ? '添加中...' : '添加'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 修改密码表单 */}
        {showChangePasswordForm && (
          <div className='mb-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-700'>
            <h5 className='text-sm font-medium text-blue-800 dark:text-blue-300 mb-3'>
              修改用户密码
            </h5>
            <div className='flex flex-col sm:flex-row gap-4 sm:gap-3'>
              <input
                type='text'
                placeholder='用户名'
                value={changePasswordUser.username}
                disabled
                className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100 cursor-not-allowed'
              />
              <input
                type='password'
                placeholder='新密码'
                value={changePasswordUser.password}
                onChange={(e) =>
                  setChangePasswordUser((prev) => ({
                    ...prev,
                    password: e.target.value,
                  }))
                }
                className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent'
              />
              <button
                onClick={handleChangePassword}
                disabled={
                  !changePasswordUser.password ||
                  isLoading(`changePassword_${changePasswordUser.username}`)
                }
                className={`w-full sm:w-auto ${
                  !changePasswordUser.password ||
                  isLoading(`changePassword_${changePasswordUser.username}`)
                    ? buttonStyles.disabled
                    : buttonStyles.primary
                }`}
              >
                {isLoading(`changePassword_${changePasswordUser.username}`)
                  ? '修改中...'
                  : '修改密码'}
              </button>
              <button
                onClick={() => {
                  setShowChangePasswordForm(false);
                  setChangePasswordUser({ username: '', password: '' });
                }}
                className={`w-full sm:w-auto ${buttonStyles.secondary}`}
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 用户列表 */}
        <div className='relative'>
          {/* 迁移遮罩层 */}
          {config.UserConfig.Users &&
            config.UserConfig.Users.filter((u) => u.role !== 'owner').length >
              0 && (
              <div className='absolute inset-0 z-20 backdrop-blur-sm bg-white/30 dark:bg-gray-900/30 rounded-lg flex items-center justify-center'>
                <div className='bg-white dark:bg-gray-800 p-6 rounded-lg shadow-xl border border-yellow-200 dark:border-yellow-800 max-w-md'>
                  <div className='flex items-center gap-3 mb-4'>
                    <AlertTriangle className='w-6 h-6 text-yellow-600 dark:text-yellow-400' />
                    <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100'>
                      需要迁移数据
                    </h3>
                  </div>
                  <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
                    检测到旧版用户数据，请先迁移到新的存储结构后再进行用户管理操作。
                  </p>
                  <p className='text-xs text-gray-500 dark:text-gray-500'>
                    请在上方的"用户统计"区域点击"立即迁移"按钮完成数据迁移。
                  </p>
                </div>
              </div>
            )}
          <div
            className='border border-gray-200 dark:border-gray-700 rounded-lg max-h-[28rem] overflow-y-auto overflow-x-auto relative'
            data-table='user-list'
          >
            <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
              <thead className='bg-gray-50 dark:bg-gray-900 sticky top-0 z-10'>
                <tr>
                  <th className='w-4' />
                  <th className='w-10 px-1 py-3 text-center'>
                    {(() => {
                      // 检查是否有权限操作任何用户
                      const hasAnyPermission = displayUsers?.some(
                        (user) =>
                          role === 'owner' ||
                          (role === 'admin' &&
                            (user.role === 'user' ||
                              user.username === currentUsername))
                      );

                      return hasAnyPermission ? (
                        <input
                          type='checkbox'
                          checked={selectAllUsers}
                          onChange={(e) =>
                            handleSelectAllUsers(e.target.checked)
                          }
                          className='w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600'
                        />
                      ) : (
                        <div className='w-4 h-4' />
                      );
                    })()}
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    用户名
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    角色
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    状态
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    成人漫画
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    用户组
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    采集源权限
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    操作
                  </th>
                </tr>
              </thead>
              {/* 按规则排序用户：自己 -> 站长(若非自己) -> 管理员 -> 其他 */}
              {(() => {
                // 如果正在加载，显示加载状态
                if (userListLoading) {
                  return (
                    <tbody>
                      <tr>
                        <td
                          colSpan={9}
                          className='px-6 py-8 text-center text-gray-500 dark:text-gray-400'
                        >
                          加载中...
                        </td>
                      </tr>
                    </tbody>
                  );
                }

                const sortedUsers = [...displayUsers].sort((a, b) => {
                  type UserInfo = (typeof displayUsers)[number];
                  const priority = (u: UserInfo) => {
                    if (u.username === currentUsername) return 0;
                    if (u.role === 'owner') return 1;
                    if (u.role === 'admin') return 2;
                    return 3;
                  };
                  return priority(a) - priority(b);
                });
                if (sortedUsers.length === 0) {
                  return (
                    <tbody>
                      <tr>
                        <td
                          colSpan={9}
                          className='px-6 py-8 text-center text-gray-500 dark:text-gray-400'
                        >
                          {trimmedUserSearch
                            ? `未找到用户名包含“${trimmedUserSearch}”的用户`
                            : '暂无用户'}
                        </td>
                      </tr>
                    </tbody>
                  );
                }

                return (
                  <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
                    {sortedUsers.map((user) => {
                      // 修改密码权限：站长可修改管理员和普通用户密码，管理员可修改普通用户和自己的密码，但任何人都不能修改站长密码
                      const canChangePassword =
                        user.role !== 'owner' && // 不能修改站长密码
                        (role === 'owner' || // 站长可以修改管理员和普通用户密码
                          (role === 'admin' &&
                            (user.role === 'user' ||
                              user.username === currentUsername))); // 管理员可以修改普通用户和自己的密码

                      // 删除用户权限：站长可删除除自己外的所有用户，管理员仅可删除普通用户
                      const canDeleteUser =
                        user.username !== currentUsername &&
                        (role === 'owner' || // 站长可以删除除自己外的所有用户
                          (role === 'admin' && user.role === 'user')); // 管理员仅可删除普通用户

                      // 其他操作权限：不能操作自己，站长可操作所有用户，管理员可操作普通用户
                      const canOperate =
                        user.username !== currentUsername &&
                        (role === 'owner' ||
                          (role === 'admin' && user.role === 'user'));

                      // 查看设备权限：站长可查看所有用户，管理员可查看普通用户和自己
                      const canViewDevices =
                        role === 'owner' ||
                        (role === 'admin' &&
                          (user.role === 'user' ||
                            user.username === currentUsername));
                      return (
                        <tr
                          key={user.username}
                          className='hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors'
                        >
                          <td className='w-4' />
                          <td className='w-10 px-1 py-3 text-center'>
                            {role === 'owner' ||
                            (role === 'admin' &&
                              (user.role === 'user' ||
                                user.username === currentUsername)) ? (
                              <input
                                type='checkbox'
                                checked={selectedUsers.has(user.username)}
                                onChange={(e) =>
                                  handleSelectUser(
                                    user.username,
                                    e.target.checked
                                  )
                                }
                                className='w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600'
                              />
                            ) : (
                              <div className='w-4 h-4' />
                            )}
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100'>
                            <div className='flex items-center gap-2'>
                              <span>{user.username}</span>
                              {user.oidcSub && (
                                <span className='px-2 py-0.5 text-xs rounded-full bg-blue-100 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300'>
                                  OIDC
                                </span>
                              )}
                            </div>
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap'>
                            <span
                              className={`px-2 py-1 text-xs rounded-full ${
                                user.role === 'owner'
                                  ? 'bg-yellow-100 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-300'
                                  : user.role === 'admin'
                                  ? 'bg-purple-100 dark:bg-purple-900/20 text-purple-800 dark:text-purple-300'
                                  : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                              }`}
                            >
                              {user.role === 'owner'
                                ? '站长'
                                : user.role === 'admin'
                                ? '管理员'
                                : '普通用户'}
                            </span>
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap'>
                            <span
                              className={`px-2 py-1 text-xs rounded-full ${
                                !user.banned
                                  ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300'
                                  : 'bg-red-100 dark:bg-red-900/20 text-red-800 dark:text-red-300'
                              }`}
                            >
                              {!user.banned ? '正常' : '已封禁'}
                            </span>
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap'>
                            {user.role === 'owner' ? (
                              <span className='text-sm text-gray-500 dark:text-gray-400'>
                                始终可见
                              </span>
                            ) : role === 'owner' ||
                              (role === 'admin' &&
                                (user.role === 'user' ||
                                  user.username === currentUsername)) ? (
                              <button
                                type='button'
                                role='switch'
                                aria-checked={Boolean(user.mangaAdult)}
                                aria-label={`允许 ${user.username} 查看成人漫画源`}
                                onClick={() =>
                                  handleSetMangaAdult(
                                    user.username,
                                    !user.mangaAdult
                                  )
                                }
                                disabled={isLoading(
                                  `setMangaAdult_${user.username}`
                                )}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full disabled:opacity-50 ${
                                  user.mangaAdult
                                    ? buttonStyles.toggleOn
                                    : buttonStyles.toggleOff
                                }`}
                              >
                                <span
                                  aria-hidden='true'
                                  className={`h-4 w-4 rounded-full ${
                                    buttonStyles.toggleThumb
                                  } motion-safe:transition-transform ${
                                    user.mangaAdult
                                      ? buttonStyles.toggleThumbOn
                                      : buttonStyles.toggleThumbOff
                                  }`}
                                />
                              </button>
                            ) : (
                              <span className='text-sm text-gray-900 dark:text-gray-100'>
                                {user.mangaAdult ? '可见' : '不可见'}
                              </span>
                            )}
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap'>
                            <div className='flex items-center space-x-2'>
                              <span className='text-sm text-gray-900 dark:text-gray-100'>
                                {user.tags && user.tags.length > 0
                                  ? user.tags.join(', ')
                                  : '无用户组'}
                              </span>
                              {/* 配置用户组按钮 */}
                              {(role === 'owner' ||
                                (role === 'admin' &&
                                  (user.role === 'user' ||
                                    user.username === currentUsername))) && (
                                <button
                                  onClick={() => handleConfigureUserGroup(user)}
                                  className={buttonStyles.roundedPrimary}
                                >
                                  配置
                                </button>
                              )}
                            </div>
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap'>
                            <div className='flex items-center space-x-2'>
                              <span className='text-sm text-gray-900 dark:text-gray-100'>
                                {user.enabledApis && user.enabledApis.length > 0
                                  ? `${user.enabledApis.length} 个源`
                                  : '无限制'}
                              </span>
                              {/* 配置采集源权限按钮 */}
                              {(role === 'owner' ||
                                (role === 'admin' &&
                                  (user.role === 'user' ||
                                    user.username === currentUsername))) && (
                                <button
                                  onClick={() => handleConfigureUserApis(user)}
                                  className={buttonStyles.roundedPrimary}
                                >
                                  配置
                                </button>
                              )}
                            </div>
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2'>
                            {/* 查看设备按钮 */}
                            {canViewDevices && (
                              <button
                                onClick={() =>
                                  handleViewUserDevices(user.username)
                                }
                                className={buttonStyles.roundedSecondary}
                              >
                                查看设备
                              </button>
                            )}
                            {/* 修改密码按钮 */}
                            {canChangePassword && (
                              <button
                                onClick={() =>
                                  handleShowChangePasswordForm(user.username)
                                }
                                className={buttonStyles.roundedPrimary}
                              >
                                修改密码
                              </button>
                            )}
                            {canOperate && (
                              <>
                                {/* 其他操作按钮 */}
                                {user.role === 'user' && (
                                  <button
                                    onClick={() =>
                                      handleSetAdmin(user.username)
                                    }
                                    disabled={isLoading(
                                      `setAdmin_${user.username}`
                                    )}
                                    className={`${buttonStyles.roundedPurple} ${
                                      isLoading(`setAdmin_${user.username}`)
                                        ? 'opacity-50 cursor-not-allowed'
                                        : ''
                                    }`}
                                  >
                                    设为管理
                                  </button>
                                )}
                                {user.role === 'admin' && (
                                  <button
                                    onClick={() =>
                                      handleRemoveAdmin(user.username)
                                    }
                                    disabled={isLoading(
                                      `removeAdmin_${user.username}`
                                    )}
                                    className={`${
                                      buttonStyles.roundedSecondary
                                    } ${
                                      isLoading(`removeAdmin_${user.username}`)
                                        ? 'opacity-50 cursor-not-allowed'
                                        : ''
                                    }`}
                                  >
                                    取消管理
                                  </button>
                                )}
                                {user.role !== 'owner' &&
                                  (!user.banned ? (
                                    <button
                                      onClick={() =>
                                        handleBanUser(user.username)
                                      }
                                      disabled={isLoading(
                                        `banUser_${user.username}`
                                      )}
                                      className={`${
                                        buttonStyles.roundedDanger
                                      } ${
                                        isLoading(`banUser_${user.username}`)
                                          ? 'opacity-50 cursor-not-allowed'
                                          : ''
                                      }`}
                                    >
                                      封禁
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() =>
                                        handleUnbanUser(user.username)
                                      }
                                      disabled={isLoading(
                                        `unbanUser_${user.username}`
                                      )}
                                      className={`${
                                        buttonStyles.roundedSuccess
                                      } ${
                                        isLoading(`unbanUser_${user.username}`)
                                          ? 'opacity-50 cursor-not-allowed'
                                          : ''
                                      }`}
                                    >
                                      解封
                                    </button>
                                  ))}
                              </>
                            )}
                            {/* 删除用户按钮 - 放在最后，使用更明显的红色样式 */}
                            {canDeleteUser && (
                              <button
                                onClick={() => handleDeleteUser(user.username)}
                                className={buttonStyles.roundedDanger}
                              >
                                删除用户
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })()}
            </table>
          </div>

          {/* 用户列表分页 */}
          {!hasOldUserData && usersV2 && userTotalPages > 1 && (
            <div className='mt-4 flex items-center justify-between px-4'>
              <div className='text-sm text-gray-600 dark:text-gray-400'>
                {trimmedUserSearch
                  ? `搜索结果 ${userTotal} 个用户`
                  : `共 ${userTotal} 个用户`}
                ，第 {userPage} / {userTotalPages} 页
              </div>
              <div className='flex items-center space-x-2'>
                <button
                  onClick={() => fetchUsersV2(1, trimmedUserSearch)}
                  disabled={userPage === 1}
                  className={`px-3 py-1 text-sm rounded ${
                    userPage === 1
                      ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600 cursor-not-allowed'
                      : 'bg-blue-500 hover:bg-blue-600 text-white'
                  }`}
                >
                  首页
                </button>
                <button
                  onClick={() => fetchUsersV2(userPage - 1, trimmedUserSearch)}
                  disabled={userPage === 1}
                  className={`px-3 py-1 text-sm rounded ${
                    userPage === 1
                      ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600 cursor-not-allowed'
                      : 'bg-blue-500 hover:bg-blue-600 text-white'
                  }`}
                >
                  上一页
                </button>
                <button
                  onClick={() => fetchUsersV2(userPage + 1, trimmedUserSearch)}
                  disabled={userPage === userTotalPages}
                  className={`px-3 py-1 text-sm rounded ${
                    userPage === userTotalPages
                      ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600 cursor-not-allowed'
                      : 'bg-blue-500 hover:bg-blue-600 text-white'
                  }`}
                >
                  下一页
                </button>
                <button
                  onClick={() =>
                    fetchUsersV2(userTotalPages, trimmedUserSearch)
                  }
                  disabled={userPage === userTotalPages}
                  className={`px-3 py-1 text-sm rounded ${
                    userPage === userTotalPages
                      ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600 cursor-not-allowed'
                      : 'bg-blue-500 hover:bg-blue-600 text-white'
                  }`}
                >
                  末页
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 查看用户设备弹窗 */}
      {showUserDevicesModal &&
        selectedDeviceUsername &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-[10002] flex items-center justify-center p-4'
            onClick={() => {
              setShowUserDevicesModal(false);
              setSelectedDeviceUsername(null);
              setUserDevices([]);
            }}
            onTouchMove={(e) => e.preventDefault()}
            onWheel={(e) => e.preventDefault()}
            style={{ touchAction: 'none' }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col'
              onClick={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              style={{ touchAction: 'auto' }}
            >
              <div className='p-6 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between'>
                <div>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    用户设备 - {selectedDeviceUsername}
                  </h3>
                  <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                    查看该用户当前仍有效的登录设备
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowUserDevicesModal(false);
                    setSelectedDeviceUsername(null);
                    setUserDevices([]);
                  }}
                  className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
                >
                  <X size={24} />
                </button>
              </div>

              <div className='flex-1 overflow-y-auto overscroll-contain p-6'>
                {userDevicesLoading ? (
                  <div className='space-y-3'>
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className='h-20 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse'
                      />
                    ))}
                    <div className='text-center text-sm text-gray-500 dark:text-gray-400'>
                      加载中...
                    </div>
                  </div>
                ) : userDevices.length === 0 ? (
                  <div className='text-center py-10'>
                    <Monitor className='w-12 h-12 mx-auto text-gray-400 dark:text-gray-500 mb-3' />
                    <p className='text-sm text-gray-500 dark:text-gray-400'>
                      暂无登录设备
                    </p>
                  </div>
                ) : (
                  <div className='space-y-3'>
                    {userDevices
                      .slice()
                      .sort((a, b) => b.lastUsed - a.lastUsed)
                      .map((device) => {
                        const DeviceIcon = getDeviceIcon(device.deviceInfo);
                        return (
                          <div
                            key={device.tokenId}
                            className={`p-4 rounded-lg border ${
                              device.isCurrent
                                ? 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-300 dark:border-yellow-700'
                                : 'bg-gray-50 dark:bg-gray-900/40 border-gray-200 dark:border-gray-700'
                            }`}
                          >
                            <div className='flex items-start gap-3'>
                              <DeviceIcon className='w-5 h-5 mt-0.5 text-gray-600 dark:text-gray-400 flex-shrink-0' />
                              <div className='min-w-0 flex-1'>
                                <div className='flex items-center gap-2'>
                                  <div className='text-sm font-medium text-gray-900 dark:text-gray-100 break-all'>
                                    {device.deviceInfo || '未知设备'}
                                  </div>
                                  {device.isCurrent && (
                                    <span className='px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 rounded-full whitespace-nowrap'>
                                      当前设备
                                    </span>
                                  )}
                                </div>
                                <div className='mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs text-gray-500 dark:text-gray-400'>
                                  <div>
                                    登录时间:{' '}
                                    {new Date(device.createdAt).toLocaleString(
                                      'zh-CN'
                                    )}
                                  </div>
                                  <div>
                                    最后活跃:{' '}
                                    {new Date(device.lastUsed).toLocaleString(
                                      'zh-CN'
                                    )}
                                  </div>
                                  <div>
                                    过期时间:{' '}
                                    {new Date(device.expiresAt).toLocaleString(
                                      'zh-CN'
                                    )}
                                  </div>
                                </div>
                              </div>
                              {!device.isCurrent && (
                                <button
                                  onClick={() =>
                                    handleRevokeUserDevice(device.tokenId)
                                  }
                                  disabled={
                                    revokingUserDevice === device.tokenId
                                  }
                                  className='ml-2 px-3 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 border border-red-200 hover:border-red-300 dark:border-red-800 dark:hover:border-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap'
                                >
                                  {revokingUserDevice === device.tokenId
                                    ? '登出中...'
                                    : '登出'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className='p-6 border-t border-gray-200 dark:border-gray-700 flex justify-end'>
                <button
                  onClick={() => {
                    setShowUserDevicesModal(false);
                    setSelectedDeviceUsername(null);
                    setUserDevices([]);
                  }}
                  className={buttonStyles.secondary}
                >
                  关闭
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 配置用户采集源权限弹窗 */}
      {showConfigureApisModal &&
        selectedUser &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => {
              setShowConfigureApisModal(false);
              setSelectedUser(null);
              setSelectedApis([]);
            }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-4xl w-full max-h-[80vh] overflow-y-auto'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    配置用户采集源权限 - {selectedUser.username}
                  </h3>
                  <button
                    onClick={() => {
                      setShowConfigureApisModal(false);
                      setSelectedUser(null);
                      setSelectedApis([]);
                    }}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-blue-600 dark:text-blue-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-blue-800 dark:text-blue-300'>
                        配置说明
                      </span>
                    </div>
                    <p className='text-sm text-blue-700 dark:text-blue-400 mt-1'>
                      提示：全不选为无限制，选中的采集源将限制用户只能访问这些源
                    </p>
                  </div>
                </div>

                {/* 采集源选择 - 多列布局 */}
                <div className='mb-6'>
                  <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                    选择可用的采集源：
                  </h4>
                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
                    {getPermissionSourceOptions(config).map((source) => (
                      <label
                        key={source.key}
                        className='flex items-center space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                      >
                        <input
                          type='checkbox'
                          checked={selectedApis.includes(source.key)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedApis([...selectedApis, source.key]);
                            } else {
                              setSelectedApis(
                                selectedApis.filter((api) => api !== source.key)
                              );
                            }
                          }}
                          className='rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700'
                        />
                        <div className='flex-1 min-w-0'>
                          <div className='text-sm font-medium text-gray-900 dark:text-gray-100 truncate'>
                            {source.name}
                          </div>
                          {source.api ? (
                            <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                              {extractDomain(source.api)}
                            </div>
                          ) : isTVBoxBridgeSource(source.key) ? (
                            <div className='text-xs text-emerald-600 dark:text-emerald-400 truncate'>
                              TVBox 桥接
                            </div>
                          ) : null}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 快速操作按钮 */}
                <div className='flex flex-wrap items-center justify-between mb-6 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg'>
                  <div className='flex space-x-2'>
                    <button
                      onClick={() => setSelectedApis([])}
                      className={buttonStyles.quickAction}
                    >
                      全不选（无限制）
                    </button>
                    <button
                      onClick={() => {
                        const allApis = getPermissionSourceOptions(config)
                          .filter((source) => !source.disabled)
                          .map((s) => s.key);
                        setSelectedApis(allApis);
                      }}
                      className={buttonStyles.quickAction}
                    >
                      全选
                    </button>
                  </div>
                  <div className='text-sm text-gray-600 dark:text-gray-400'>
                    已选择：
                    <span className='font-medium text-blue-600 dark:text-blue-400'>
                      {selectedApis.length > 0
                        ? `${selectedApis.length} 个源`
                        : '无限制'}
                    </span>
                  </div>
                </div>

                {/* 操作按钮 */}
                <div className='flex justify-end space-x-3'>
                  <button
                    onClick={() => {
                      setShowConfigureApisModal(false);
                      setSelectedUser(null);
                      setSelectedApis([]);
                    }}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                  >
                    取消
                  </button>
                  <button
                    onClick={handleSaveUserApis}
                    disabled={isLoading(
                      `saveUserApis_${selectedUser?.username}`
                    )}
                    className={`px-6 py-2.5 text-sm font-medium ${
                      isLoading(`saveUserApis_${selectedUser?.username}`)
                        ? buttonStyles.disabled
                        : buttonStyles.success
                    }`}
                  >
                    {isLoading(`saveUserApis_${selectedUser?.username}`)
                      ? '配置中...'
                      : '确认配置'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 添加用户组弹窗 */}
      {showAddUserGroupForm &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => {
              setShowAddUserGroupForm(false);
              setNewUserGroup({
                name: '',
                enabledApis: [],
                permissions: [...DEFAULT_GROUP_PERMISSIONS],
              });
            }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-4xl w-full max-h-[80vh] overflow-y-auto'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    添加新用户组
                  </h3>
                  <button
                    onClick={() => {
                      setShowAddUserGroupForm(false);
                      setNewUserGroup({
                        name: '',
                        enabledApis: [],
                        permissions: [...DEFAULT_GROUP_PERMISSIONS],
                      });
                    }}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='space-y-6'>
                  {/* 用户组名称 */}
                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                      用户组名称
                    </label>
                    <input
                      type='text'
                      placeholder='请输入用户组名称'
                      value={newUserGroup.name}
                      onChange={(e) =>
                        setNewUserGroup((prev) => ({
                          ...prev,
                          name: e.target.value,
                        }))
                      }
                      className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                    />
                  </div>

                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                      功能权限
                    </label>
                    <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
                      {FEATURE_PERMISSION_OPTIONS.map((permission) => (
                        <label
                          key={permission.key}
                          className='flex items-start space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                        >
                          <input
                            type='checkbox'
                            checked={newUserGroup.permissions.includes(
                              permission.key
                            )}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setNewUserGroup((prev) => ({
                                  ...prev,
                                  permissions: [
                                    ...prev.permissions,
                                    permission.key,
                                  ],
                                }));
                              } else {
                                setNewUserGroup((prev) => ({
                                  ...prev,
                                  permissions: prev.permissions.filter(
                                    (item) => item !== permission.key
                                  ),
                                }));
                              }
                            }}
                            className='mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700'
                          />
                          <div className='flex-1 min-w-0'>
                            <div className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                              {permission.label}
                            </div>
                            <div className='text-xs text-gray-500 dark:text-gray-400'>
                              {permission.description}
                            </div>
                          </div>
                        </label>
                      ))}
                    </div>
                    <div className='mt-4 flex space-x-2'>
                      <button
                        type='button'
                        onClick={() =>
                          setNewUserGroup((prev) => ({
                            ...prev,
                            permissions: [],
                          }))
                        }
                        className={buttonStyles.quickAction}
                      >
                        全不选
                      </button>
                      <button
                        type='button'
                        onClick={() =>
                          setNewUserGroup((prev) => ({
                            ...prev,
                            permissions: [...DEFAULT_GROUP_PERMISSIONS],
                          }))
                        }
                        className={buttonStyles.quickAction}
                      >
                        全选
                      </button>
                    </div>
                  </div>

                  {/* 可用视频源 */}
                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                      可用视频源
                    </label>
                    <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                      {getPermissionSourceOptions(config).map((source) => (
                        <label
                          key={source.key}
                          className='flex items-center space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                        >
                          <input
                            type='checkbox'
                            checked={newUserGroup.enabledApis.includes(
                              source.key
                            )}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setNewUserGroup((prev) => ({
                                  ...prev,
                                  enabledApis: [
                                    ...prev.enabledApis,
                                    source.key,
                                  ],
                                }));
                              } else {
                                setNewUserGroup((prev) => ({
                                  ...prev,
                                  enabledApis: prev.enabledApis.filter(
                                    (api) => api !== source.key
                                  ),
                                }));
                              }
                            }}
                            className='rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700'
                          />
                          <div className='flex-1 min-w-0'>
                            <div className='text-sm font-medium text-gray-900 dark:text-gray-100 truncate'>
                              {source.name}
                            </div>
                            {source.api ? (
                              <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                                {extractDomain(source.api)}
                              </div>
                            ) : isTVBoxBridgeSource(source.key) ? (
                              <div className='text-xs text-emerald-600 dark:text-emerald-400 truncate'>
                                TVBox 桥接
                              </div>
                            ) : null}
                          </div>
                        </label>
                      ))}
                    </div>

                    {/* 快速操作按钮 */}
                    <div className='mt-4 flex space-x-2'>
                      <button
                        onClick={() =>
                          setNewUserGroup((prev) => ({
                            ...prev,
                            enabledApis: [],
                          }))
                        }
                        className={buttonStyles.quickAction}
                      >
                        全不选（无限制）
                      </button>
                      <button
                        onClick={() => {
                          const allApis = getPermissionSourceOptions(config)
                            .filter((source) => !source.disabled)
                            .map((s) => s.key);
                          setNewUserGroup((prev) => ({
                            ...prev,
                            enabledApis: allApis,
                          }));
                        }}
                        className={buttonStyles.quickAction}
                      >
                        全选
                      </button>
                    </div>
                  </div>

                  {/* 操作按钮 */}
                  <div className='flex justify-end space-x-3 pt-4 border-t border-gray-200 dark:border-gray-700'>
                    <button
                      onClick={() => {
                        setShowAddUserGroupForm(false);
                        setNewUserGroup({
                          name: '',
                          enabledApis: [],
                          permissions: [...DEFAULT_GROUP_PERMISSIONS],
                        });
                      }}
                      className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                    >
                      取消
                    </button>
                    <button
                      onClick={handleAddUserGroup}
                      disabled={
                        !newUserGroup.name.trim() ||
                        isLoading('userGroup_add_new')
                      }
                      className={`px-6 py-2.5 text-sm font-medium ${
                        !newUserGroup.name.trim() ||
                        isLoading('userGroup_add_new')
                          ? buttonStyles.disabled
                          : buttonStyles.primary
                      }`}
                    >
                      {isLoading('userGroup_add_new')
                        ? '添加中...'
                        : '添加用户组'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 编辑用户组弹窗 */}
      {showEditUserGroupForm &&
        editingUserGroup &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => {
              setShowEditUserGroupForm(false);
              setEditingUserGroup(null);
            }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-4xl w-full max-h-[80vh] overflow-y-auto'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    编辑用户组 - {editingUserGroup.name}
                  </h3>
                  <button
                    onClick={() => {
                      setShowEditUserGroupForm(false);
                      setEditingUserGroup(null);
                    }}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='space-y-6'>
                  {/* 可用视频源 */}
                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                      可用视频源
                    </label>
                    <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                      {getPermissionSourceOptions(config).map((source) => (
                        <label
                          key={source.key}
                          className='flex items-center space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                        >
                          <input
                            type='checkbox'
                            checked={editingUserGroup.enabledApis.includes(
                              source.key
                            )}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setEditingUserGroup((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        enabledApis: [
                                          ...prev.enabledApis,
                                          source.key,
                                        ],
                                      }
                                    : null
                                );
                              } else {
                                setEditingUserGroup((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        enabledApis: prev.enabledApis.filter(
                                          (api) => api !== source.key
                                        ),
                                      }
                                    : null
                                );
                              }
                            }}
                            className='rounded border-gray-300 text-purple-600 focus:ring-purple-500 dark:border-gray-600 dark:bg-gray-700'
                          />
                          <div className='flex-1 min-w-0'>
                            <div className='text-sm font-medium text-gray-900 dark:text-gray-100 truncate'>
                              {source.name}
                            </div>
                            {source.api ? (
                              <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                                {extractDomain(source.api)}
                              </div>
                            ) : isTVBoxBridgeSource(source.key) ? (
                              <div className='text-xs text-emerald-600 dark:text-emerald-400 truncate'>
                                TVBox 桥接
                              </div>
                            ) : null}
                          </div>
                        </label>
                      ))}
                    </div>

                    {/* 快速操作按钮 */}
                    <div className='mt-4 flex space-x-2'>
                      <button
                        onClick={() =>
                          setEditingUserGroup((prev) =>
                            prev ? { ...prev, enabledApis: [] } : null
                          )
                        }
                        className={buttonStyles.quickAction}
                      >
                        全不选（无限制）
                      </button>
                      <button
                        onClick={() => {
                          const allApis = getPermissionSourceOptions(config)
                            .filter((source) => !source.disabled)
                            .map((s) => s.key);
                          setEditingUserGroup((prev) =>
                            prev ? { ...prev, enabledApis: allApis } : null
                          );
                        }}
                        className={buttonStyles.quickAction}
                      >
                        全选
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                      功能权限
                    </label>
                    <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
                      {FEATURE_PERMISSION_OPTIONS.map((permission) => (
                        <label
                          key={permission.key}
                          className='flex items-start space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                        >
                          <input
                            type='checkbox'
                            checked={editingUserGroup.permissions.includes(
                              permission.key
                            )}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setEditingUserGroup((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        permissions: [
                                          ...prev.permissions,
                                          permission.key,
                                        ],
                                      }
                                    : null
                                );
                              } else {
                                setEditingUserGroup((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        permissions: prev.permissions.filter(
                                          (item) => item !== permission.key
                                        ),
                                      }
                                    : null
                                );
                              }
                            }}
                            className='mt-0.5 rounded border-gray-300 text-purple-600 focus:ring-purple-500 dark:border-gray-600 dark:bg-gray-700'
                          />
                          <div className='flex-1 min-w-0'>
                            <div className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                              {permission.label}
                            </div>
                            <div className='text-xs text-gray-500 dark:text-gray-400'>
                              {permission.description}
                            </div>
                          </div>
                        </label>
                      ))}
                    </div>
                    <div className='mt-4 flex space-x-2'>
                      <button
                        type='button'
                        onClick={() =>
                          setEditingUserGroup((prev) =>
                            prev ? { ...prev, permissions: [] } : null
                          )
                        }
                        className={buttonStyles.quickAction}
                      >
                        全不选
                      </button>
                      <button
                        type='button'
                        onClick={() =>
                          setEditingUserGroup((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  permissions: [...DEFAULT_GROUP_PERMISSIONS],
                                }
                              : null
                          )
                        }
                        className={buttonStyles.quickAction}
                      >
                        全选
                      </button>
                    </div>
                  </div>

                  {/* 操作按钮 */}
                  <div className='flex justify-end space-x-3 pt-4 border-t border-gray-200 dark:border-gray-700'>
                    <button
                      onClick={() => {
                        setShowEditUserGroupForm(false);
                        setEditingUserGroup(null);
                      }}
                      className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                    >
                      取消
                    </button>
                    <button
                      onClick={handleEditUserGroup}
                      disabled={isLoading(
                        `userGroup_edit_${editingUserGroup?.name}`
                      )}
                      className={`px-6 py-2.5 text-sm font-medium ${
                        isLoading(`userGroup_edit_${editingUserGroup?.name}`)
                          ? buttonStyles.disabled
                          : buttonStyles.primary
                      }`}
                    >
                      {isLoading(`userGroup_edit_${editingUserGroup?.name}`)
                        ? '保存中...'
                        : '保存修改'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 配置用户组弹窗 */}
      {showConfigureUserGroupModal &&
        selectedUserForGroup &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => {
              setShowConfigureUserGroupModal(false);
              setSelectedUserForGroup(null);
              setSelectedUserGroups([]);
            }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-4xl w-full max-h-[80vh] overflow-y-auto'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    配置用户组 - {selectedUserForGroup.username}
                  </h3>
                  <button
                    onClick={() => {
                      setShowConfigureUserGroupModal(false);
                      setSelectedUserForGroup(null);
                      setSelectedUserGroups([]);
                    }}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-blue-600 dark:text-blue-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-blue-800 dark:text-blue-300'>
                        配置说明
                      </span>
                    </div>
                    <p className='text-sm text-blue-700 dark:text-blue-400 mt-1'>
                      提示：选择"无用户组"为无限制，选择特定用户组将限制用户只能访问该用户组允许的采集源
                    </p>
                  </div>
                </div>

                {/* 用户组选择 - 下拉选择器 */}
                <div className='mb-6'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    选择用户组：
                  </label>
                  <select
                    value={
                      selectedUserGroups.length > 0 ? selectedUserGroups[0] : ''
                    }
                    onChange={(e) => {
                      const value = e.target.value;
                      setSelectedUserGroups(value ? [value] : []);
                    }}
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors'
                  >
                    <option value=''>无用户组（无限制）</option>
                    {userGroups.map((group) => (
                      <option key={group.name} value={group.name}>
                        {group.name}{' '}
                        {group.enabledApis && group.enabledApis.length > 0
                          ? `(${group.enabledApis.length} 个源)`
                          : ''}
                      </option>
                    ))}
                  </select>
                  <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
                    选择"无用户组"为无限制，选择特定用户组将限制用户只能访问该用户组允许的采集源
                  </p>
                </div>

                {/* 操作按钮 */}
                <div className='flex justify-end space-x-3'>
                  <button
                    onClick={() => {
                      setShowConfigureUserGroupModal(false);
                      setSelectedUserForGroup(null);
                      setSelectedUserGroups([]);
                    }}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                  >
                    取消
                  </button>
                  <button
                    onClick={handleSaveUserGroups}
                    disabled={isLoading(
                      `saveUserGroups_${selectedUserForGroup?.username}`
                    )}
                    className={`px-6 py-2.5 text-sm font-medium ${
                      isLoading(
                        `saveUserGroups_${selectedUserForGroup?.username}`
                      )
                        ? buttonStyles.disabled
                        : buttonStyles.success
                    }`}
                  >
                    {isLoading(
                      `saveUserGroups_${selectedUserForGroup?.username}`
                    )
                      ? '配置中...'
                      : '确认配置'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 删除用户组确认弹窗 */}
      {showDeleteUserGroupModal &&
        deletingUserGroup &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => {
              setShowDeleteUserGroupModal(false);
              setDeletingUserGroup(null);
            }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-2xl w-full'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    确认删除用户组
                  </h3>
                  <button
                    onClick={() => {
                      setShowDeleteUserGroupModal(false);
                      setDeletingUserGroup(null);
                    }}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <div className='bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-red-600 dark:text-red-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-red-800 dark:text-red-300'>
                        危险操作警告
                      </span>
                    </div>
                    <p className='text-sm text-red-700 dark:text-red-400'>
                      删除用户组 <strong>{deletingUserGroup.name}</strong>{' '}
                      将影响所有使用该组的用户，此操作不可恢复！
                    </p>
                  </div>

                  {deletingUserGroup.affectedUsers.length > 0 ? (
                    <div className='bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4'>
                      <div className='flex items-center space-x-2 mb-2'>
                        <svg
                          className='w-5 h-5 text-yellow-600 dark:text-yellow-400'
                          fill='none'
                          stroke='currentColor'
                          viewBox='0 0 24 24'
                        >
                          <path
                            strokeLinecap='round'
                            strokeLinejoin='round'
                            strokeWidth={2}
                            d='M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                          />
                        </svg>
                        <span className='text-sm font-medium text-yellow-800 dark:text-yellow-300'>
                          ⚠️ 将影响 {deletingUserGroup.affectedUsers.length}{' '}
                          个用户：
                        </span>
                      </div>
                      <div className='space-y-1'>
                        {deletingUserGroup.affectedUsers.map((user, index) => (
                          <div
                            key={index}
                            className='text-sm text-yellow-700 dark:text-yellow-300'
                          >
                            • {user.username} ({user.role})
                          </div>
                        ))}
                      </div>
                      <p className='text-xs text-yellow-600 dark:text-yellow-400 mt-2'>
                        这些用户的用户组将被自动移除
                      </p>
                    </div>
                  ) : (
                    <div className='bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4'>
                      <div className='flex items-center space-x-2'>
                        <svg
                          className='w-5 h-5 text-green-600 dark:text-green-400'
                          fill='none'
                          stroke='currentColor'
                          viewBox='0 0 24 24'
                        >
                          <path
                            strokeLinecap='round'
                            strokeLinejoin='round'
                            strokeWidth={2}
                            d='M5 13l4 4L19 7'
                          />
                        </svg>
                        <span className='text-sm font-medium text-green-800 dark:text-green-300'>
                          ✅ 当前没有用户使用此用户组
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 操作按钮 */}
                <div className='flex justify-end space-x-3'>
                  <button
                    onClick={() => {
                      setShowDeleteUserGroupModal(false);
                      setDeletingUserGroup(null);
                    }}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                  >
                    取消
                  </button>
                  <button
                    onClick={handleConfirmDeleteUserGroup}
                    disabled={isLoading(
                      `userGroup_delete_${deletingUserGroup?.name}`
                    )}
                    className={`px-6 py-2.5 text-sm font-medium ${
                      isLoading(`userGroup_delete_${deletingUserGroup?.name}`)
                        ? buttonStyles.disabled
                        : buttonStyles.danger
                    }`}
                  >
                    {isLoading(`userGroup_delete_${deletingUserGroup?.name}`)
                      ? '删除中...'
                      : '确认删除'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 删除用户确认弹窗 */}
      {showDeleteUserModal &&
        deletingUser &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => {
              setShowDeleteUserModal(false);
              setDeletingUser(null);
            }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-2xl w-full'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    确认删除用户
                  </h3>
                  <button
                    onClick={() => {
                      setShowDeleteUserModal(false);
                      setDeletingUser(null);
                    }}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <div className='bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-red-600 dark:text-red-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-red-800 dark:text-red-300'>
                        危险操作警告
                      </span>
                    </div>
                    <p className='text-sm text-red-700 dark:text-red-400'>
                      删除用户 <strong>{deletingUser}</strong>{' '}
                      将同时删除其搜索历史、播放记录和收藏夹，此操作不可恢复！
                    </p>
                  </div>

                  {/* 操作按钮 */}
                  <div className='flex justify-end space-x-3'>
                    <button
                      onClick={() => {
                        setShowDeleteUserModal(false);
                        setDeletingUser(null);
                      }}
                      className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                    >
                      取消
                    </button>
                    <button
                      onClick={handleConfirmDeleteUser}
                      className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.danger}`}
                    >
                      确认删除
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 批量设置用户组弹窗 */}
      {showBatchUserGroupModal &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => {
              setShowBatchUserGroupModal(false);
              setSelectedUserGroup('');
            }}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-2xl w-full'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    批量设置用户组
                  </h3>
                  <button
                    onClick={() => {
                      setShowBatchUserGroupModal(false);
                      setSelectedUserGroup('');
                    }}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4 mb-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-blue-600 dark:text-blue-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-blue-800 dark:text-blue-300'>
                        批量操作说明
                      </span>
                    </div>
                    <p className='text-sm text-blue-700 dark:text-blue-400'>
                      将为选中的 <strong>{selectedUsers.size} 个用户</strong>{' '}
                      设置用户组，选择"无用户组"为无限制
                    </p>
                  </div>

                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                      选择用户组：
                    </label>
                    <select
                      onChange={(e) => setSelectedUserGroup(e.target.value)}
                      className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors'
                      value={selectedUserGroup}
                    >
                      <option value=''>无用户组（无限制）</option>
                      {userGroups.map((group) => (
                        <option key={group.name} value={group.name}>
                          {group.name}{' '}
                          {group.enabledApis && group.enabledApis.length > 0
                            ? `(${group.enabledApis.length} 个源)`
                            : ''}
                        </option>
                      ))}
                    </select>
                    <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
                      选择"无用户组"为无限制，选择特定用户组将限制用户只能访问该用户组允许的采集源
                    </p>
                  </div>
                </div>

                {/* 操作按钮 */}
                <div className='flex justify-end space-x-3'>
                  <button
                    onClick={() => {
                      setShowBatchUserGroupModal(false);
                      setSelectedUserGroup('');
                    }}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                  >
                    取消
                  </button>
                  <button
                    onClick={() => handleBatchSetUserGroup(selectedUserGroup)}
                    disabled={isLoading('batchSetUserGroup')}
                    className={`px-6 py-2.5 text-sm font-medium ${
                      isLoading('batchSetUserGroup')
                        ? buttonStyles.disabled
                        : buttonStyles.success
                    }`}
                  >
                    {isLoading('batchSetUserGroup') ? '设置中...' : '确认设置'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 通用弹窗组件 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
        onConfirm={alertModal.onConfirm}
      />
    </div>
  );
};

interface OpenListServer extends OpenListExtraSource {
  id: number;
  /** 資料夾路徑裡現在用的名稱，改名時要跟著換 */
  was: string;
  fresh?: boolean;
}

const OpenListServerFold = ({
  server,
  open,
  onChange,
  onRename,
  onRemove,
}: {
  server: OpenListServer;
  open: boolean;
  onChange: (patch: Partial<OpenListServer>) => void;
  onRename: () => void;
  onRemove: () => void;
}) => {
  const { name, url, username, password } = server;
  const test = useTest(
    JSON.stringify([url, username, password]),
    '連不上',
    HOST_HINT
  );
  const ready = !!url && !!username && !!password;
  return (
    <Fold
      title={name.trim() || '新的一台'}
      open={open}
      sub={
        <>
          {url.replace(/^https?:\/\//, '') || '還沒填網址'}
          {test.result && (
            <span className={test.result.ok ? 'ui-ok' : 'ui-bad-t'}>
              {test.result.ok ? '　已連上' : '　連不上'}
            </span>
          )}
        </>
      }
    >
      <div className='ui-ab-f ui-c2'>
        <Field
          label='名稱'
          hint={`不能和別台一樣，不能有 @，也不能叫「${MAIN_SOURCE_NAME}」`}
          value={name}
          autoFocus={server.fresh}
          onChange={(event) => onChange({ name: event.target.value })}
          onBlur={onRename}
        />
        <Field
          label='伺服器網址'
          type='url'
          placeholder='https://files.example.com'
          value={url}
          onChange={(event) => onChange({ url: event.target.value })}
        />
        <Field
          label='帳號'
          autoComplete='off'
          value={username}
          onChange={(event) => onChange({ username: event.target.value })}
        />
        <Secret
          label='密碼'
          value={password}
          onChange={(value) => onChange({ password: value })}
        />
      </div>
      <TestRow
        result={test.result}
        busy={test.busy}
        disabled={!ready}
        idleSub={ready ? undefined : '網址、帳號、密碼都填好再按'}
        onTest={() =>
          void test.run(async () => {
            await sendJson('/api/openlist/check', { url, username, password });
            return { title: '已連上', sub: '帳號可以登入' };
          })
        }
      />
      <div>
        <Btn sm kind='dt' icon={Trash2} onClick={onRemove}>
          移除這一台
        </Btn>
      </div>
    </Fold>
  );
};

/** 去掉前面的「伺服器名稱@」，看路徑有沒有填 */
const openListPathOf = (value: string) => value.replace(/^[^/@]+@/, '').trim();

// 私人影库配置组件
const OpenListConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.OpenListConfig;
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    url: saved?.URL || '',
    username: saved?.Username || '',
    password: saved?.Password || '',
    folders:
      saved?.RootPaths || (saved?.RootPath ? [saved.RootPath] : ['/']),
    offline: saved?.OfflineDownloadPath || '/',
    servers: (saved?.ExtraSources || []).map(
      (source, id): OpenListServer => ({
        id,
        was: source.name || '',
        name: source.name || '',
        url: source.url || '',
        username: source.username || '',
        password: source.password || '',
      })
    ),
    rules: Object.entries(saved?.PathMeta || {}).map(([path, meta], id) => ({
      id,
      path,
      category: meta?.category || '',
      refresh14m: Boolean(meta?.refresh14m),
      proxyPlay: Boolean(meta?.proxyPlay),
      minutes: String(
        meta?.proxyCacheMinutes > 0 ? meta.proxyCacheMinutes : 60
      ),
      fresh: false,
    })),
    interval: String(saved?.ScanInterval || 0),
    mode: saved?.ScanMode || 'hybrid',
    original: saved?.DisableVideoPreview || false,
  });
  const { folders, servers, rules } = draft;
  const { busy, run } = useTask();
  const test = useTest(
    JSON.stringify([draft.url, draft.username, draft.password]),
    '連不上',
    HOST_HINT
  );
  const [sheet, setSheet] = useState<'servers' | 'rules' | null>(null);
  const [found, setFound] = useState<{ all: number; failed: number } | null>(
    null
  );

  const account = {
    url: draft.url,
    username: draft.username,
    password: draft.password,
  };
  const ready = !!draft.url && !!draft.username && !!draft.password;
  const sourceNames = Array.from(
    new Set([MAIN_SOURCE_NAME, ...servers.map((server) => server.was)])
  ).filter(Boolean);

  const scannable = Boolean(
    saved?.Enabled && saved.URL && saved.Username && saved.Password
  );
  useEffect(() => {
    if (!scannable) return;
    fetch('/api/openlist/list?page=1&pageSize=1&includeFailed=true')
      .then((response) => response.json())
      .then((data) =>
        setFound(
          data.success ? { all: data.allTotal, failed: data.failedTotal } : null
        )
      )
      .catch(() => {
        // 這裡只是順便寫有幾部，讀不到就不寫，點進去會說原因
      });
  }, [scannable]);

  const setFolder = (at: number, value: string) =>
    set({ folders: folders.map((item, index) => (index === at ? value : item)) });
  const setServer = (id: number, patch: Partial<OpenListServer>) =>
    set({
      servers: servers.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  const setRule = (id: number, patch: Partial<(typeof rules)[number]>) =>
    set({
      rules: rules.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  const nextId = (rows: { id: number }[]) =>
    Math.max(-1, ...rows.map((row) => row.id)) + 1;

  // 伺服器改名後，用到它的資料夾一起換成新名稱
  const rename = ({ id, was, name: typed }: OpenListServer) => {
    const name = typed.trim();
    const taken = [
      MAIN_SOURCE_NAME,
      ...servers.filter((item) => item.id !== id).map((item) => item.was),
    ];
    if (!name || name === was || name.includes('@') || taken.includes(name)) {
      return;
    }
    const move = (path: string) =>
      was && path.startsWith(`${was}@`)
        ? `${name}${path.slice(was.length)}`
        : path;
    set({
      servers: servers.map((item) =>
        item.id === id ? { ...item, was: name } : item
      ),
      folders: folders.map(move),
      offline: move(draft.offline),
      rules: rules.map((rule) => ({ ...rule, path: move(rule.path) })),
    });
  };

  const removeServer = ({ id, was }: OpenListServer) => {
    const used = [...folders, draft.offline, ...rules.map((rule) => rule.path)];
    if (was && used.some((path) => path.startsWith(`${was}@`))) {
      toast(`還有資料夾放在「${was}」，先把那些資料夾換到別台`, { bad: true });
      return;
    }
    set({ servers: servers.filter((item) => item.id !== id) });
  };

  const findProblem = () => {
    if (draft.enabled && !ready) {
      return '要開放私人影庫，先填主要伺服器的網址、帳號和密碼';
    }
    if ([...folders, draft.offline].some((path) => !openListPathOf(path))) {
      return '有資料夾的路徑沒填，放在最上層就填 /';
    }
    const names = servers.map((server) => server.name.trim());
    if (names.includes('')) return '有一台備用伺服器沒有名稱';
    const wrong = names.find(
      (name) => name.includes('@') || name === MAIN_SOURCE_NAME
    );
    if (wrong) return `備用伺服器不能叫「${wrong}」`;
    if (new Set(names).size < names.length) return '有兩台備用伺服器同名';
    const partial = servers.find(
      (server) => !server.url || !server.username || !server.password
    );
    if (draft.enabled && partial) {
      return `「${partial.name}」的網址、帳號和密碼要填完`;
    }
    const rulePaths = rules.map((rule) => rule.path.trim());
    if (rulePaths.some((path) => !openListPathOf(path))) {
      return '有一條資料夾規則沒填路徑';
    }
    if (new Set(rulePaths).size < rulePaths.length) {
      return '有兩條資料夾規則是同一個資料夾';
    }
    const interval = Number(draft.interval);
    if (interval !== 0 && !(interval >= 60)) {
      return '自動掃描最短 60 分鐘，不要自動掃描就填 0';
    }
    return '';
  };

  const handleSave = async () => {
    const problem = findProblem();
    if (problem) {
      toast(problem, { bad: true });
      return;
    }
    if (!(await okToSave(changed('url'), test.result))) return;
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/openlist', {
        action: 'save',
        Enabled: draft.enabled,
        URL: draft.url,
        Username: draft.username,
        Password: draft.password,
        RootPaths: folders,
        ExtraSources: servers.map((server) => ({
          name: server.name.trim(),
          url: server.url.trim(),
          username: server.username.trim(),
          password: server.password,
        })),
        OfflineDownloadPath: draft.offline,
        ScanInterval: Number(draft.interval),
        ScanMode: draft.mode,
        DisableVideoPreview: draft.original,
        PathMeta: Object.fromEntries(
          rules.map((rule) => {
            const minutes = Number(rule.minutes);
            return [
              rule.path.trim(),
              {
                category: rule.category.trim(),
                refresh14m: rule.refresh14m,
                proxyPlay: rule.proxyPlay,
                proxyCacheMinutes:
                  minutes > 0
                    ? Math.min(Math.max(Math.round(minutes), 1), 1440)
                    : 60,
              },
            ];
          })
        ),
      });
      settle();
      setSheet(null);
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const saveInSheet = (
    <Btn
      kind='p'
      wide
      busy={busy === 'save'}
      onClick={() => void handleSave()}
    >
      儲存
    </Btn>
  );

  return (
    <>
      <AdminHead sub='把 OpenList 裡的影片變成私人影庫' />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '一台已經放了影片的 OpenList。',
                '資料夾用片名命名，例如「夜航燈塔 (2026)」，才對得到海報和簡介。',
                <Fragment key='site'>
                  <Link className='ui-ab-l' href='/admin?s=site'>
                    網站設定
                  </Link>
                  裡要先填好 TMDB 金鑰。
                </Fragment>,
              ]}
            </Steps>
            <List title='更多設定'>
              <Li
                icon={Server}
                name='備用伺服器'
                sub={servers.length ? `有 ${servers.length} 台` : '還沒有'}
                onClick={() => setSheet('servers')}
              />
              <Li
                icon={Route}
                name='資料夾規則'
                sub={
                  rules.length
                    ? `有 ${rules.length} 條，決定分類和播放方式`
                    : '還沒有，可以決定分類和播放方式'
                }
                onClick={() => setSheet('rules')}
              />
            </List>
            <Fold title='進階' sub='自動掃描、認片方式、畫質' open>
              <Unit
                label='每隔多久自動掃描'
                unit='分鐘'
                hint='填 0 就不自動掃描，最短 60 分鐘'
                min={0}
                value={draft.interval}
                onChange={(interval) => set({ interval })}
              />
              <h4 className='ui-lt'>怎麼認出是哪部片</h4>
              <Opts
                label='怎麼認出是哪部片'
                value={draft.mode}
                options={[
                  {
                    value: 'hybrid',
                    label: '都試試看',
                    sub: '建議用這個。先查種子資料庫，查不到再看名字',
                  },
                  {
                    value: 'torrent',
                    label: '種子資料庫',
                    sub: '只查種子資料庫，查不到就留著等你修正',
                  },
                  {
                    value: 'name',
                    label: '看名字',
                    sub: '只看資料夾名稱',
                  },
                ]}
                onChange={(mode) => set({ mode })}
              />
              <List>
                <Sw
                  name='直接播原始檔'
                  sub='不用 OpenList 的預覽畫質。畫質最好，也最吃網路'
                  checked={draft.original}
                  onChange={(original) => set({ original })}
                />
              </List>
            </Fold>
          </>
        }
      >
        <List>
          <Sw
            name='開放私人影庫'
            sub='關掉後看不到入口，也不會自動掃描'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
          <Li
            icon={Film}
            name='影片清單'
            sub={
              found
                ? `找到 ${found.all} 部${
                    found.failed ? `，${found.failed} 部還不知道是哪部片` : ''
                  }`
                : '看掃描到哪些片、修正認錯的片名'
            }
            href='/admin?s=openlist&p=list'
          />
        </List>
        <h3 className='ui-lt'>主要伺服器</h3>
        <div className='ui-ab-f'>
          <Field
            label='伺服器網址'
            type='url'
            placeholder='https://files.example.com'
            value={draft.url}
            onChange={(event) => set({ url: event.target.value })}
          />
        </div>
        <div className='ui-ab-f ui-c2'>
          <Field
            label='帳號'
            autoComplete='off'
            value={draft.username}
            onChange={(event) => set({ username: event.target.value })}
          />
          <Secret
            label='密碼'
            value={draft.password}
            onChange={(password) => set({ password })}
          />
        </div>
        <TestRow
          result={test.result}
          busy={test.busy}
          disabled={!ready}
          idleSub={ready ? undefined : '網址、帳號、密碼都填好再按'}
          onTest={() =>
            void test.run(async () => {
              await sendJson('/api/openlist/check', account);
              return { title: '已連上', sub: '帳號可以登入' };
            })
          }
        />
        <h3 className='ui-lt'>影片放在哪些資料夾</h3>
        <div className='ui-ab-f'>
          {folders.map((folder, index) => (
            <OpenListPathInput
              key={index}
              label={`第 ${index + 1} 個影片資料夾的路徑`}
              value={folder}
              sourceNames={sourceNames}
              onChange={(value) => setFolder(index, value)}
              last={
                <Btn
                  sm
                  kind='dt'
                  disabled={folders.length === 1}
                  aria-label={`移除第 ${index + 1} 個影片資料夾`}
                  onClick={() =>
                    set({ folders: folders.filter((_, at) => at !== index) })
                  }
                >
                  移除
                </Btn>
              }
            />
          ))}
          <div>
            <Btn
              sm
              icon={Plus}
              onClick={() => set({ folders: [...folders, ''] })}
            >
              再加一個資料夾
            </Btn>
          </div>
        </div>
        <h3 className='ui-lt'>離線下載存到</h3>
        <div className='ui-ab-f'>
          <OpenListPathInput
            label='離線下載的資料夾路徑'
            value={draft.offline}
            sourceNames={sourceNames}
            onChange={(offline) => set({ offline })}
          />
          <p className='ui-dim'>
            使用者按「存到私人影庫」時會先帶入這裡，當下還可以改。
          </p>
        </div>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>

      <Sheet
        open={sheet === 'servers'}
        onClose={() => setSheet(null)}
        title='備用伺服器'
        wide
        foot={saveInSheet}
      >
        <div className='ui-ab-b'>
          <p className='ui-dim'>
            影片分散在好幾台時用。加好以後，選資料夾時就能挑是哪一台。
          </p>
          {servers.map((server, index) => (
            <OpenListServerFold
              key={server.id}
              server={server}
              open={index === 0 || !!server.fresh}
              onChange={(patch) => setServer(server.id, patch)}
              onRename={() => rename(server)}
              onRemove={() => removeServer(server)}
            />
          ))}
          <div>
            <Btn
              sm
              icon={Plus}
              onClick={() =>
                set({
                  servers: [
                    ...servers,
                    {
                      id: nextId(servers),
                      was: '',
                      name: '',
                      url: '',
                      username: '',
                      password: '',
                      fresh: true,
                    },
                  ],
                })
              }
            >
              再加一台
            </Btn>
          </div>
        </div>
      </Sheet>

      <Sheet
        open={sheet === 'rules'}
        onClose={() => setSheet(null)}
        title='資料夾規則'
        wide
        foot={saveInSheet}
      >
        <div className='ui-ab-b'>
          <p className='ui-dim'>
            不同資料夾可以用不同的分類和播放方式。選「每一台」就是全部伺服器都套用。兩條都符合時，用路徑比較長的那條。
          </p>
          {rules.map((rule, index) => {
            const at = sourceNames.find((name) =>
              rule.path.startsWith(`${name}@`)
            );
            return (
              <Fold
                key={rule.id}
                open={index === 0 || rule.fresh}
                title={openListPathOf(rule.path) || '新的規則'}
                sub={
                  <>
                    {at ? openListLabel(at) : '每一台'}
                    {'　分類：'}
                    {rule.category || '沒有'}
                  </>
                }
              >
                <div className='ui-ab-f'>
                  <OpenListPathInput
                    every
                    label='規則套用的資料夾路徑'
                    placeholder='例如 /影片/電影'
                    autoFocus={rule.fresh}
                    value={rule.path}
                    sourceNames={sourceNames}
                    onChange={(path) => setRule(rule.id, { path })}
                  />
                  <Field
                    label='放到哪個分類'
                    hint='影庫裡會多一個這個名字的分類'
                    value={rule.category}
                    onChange={(event) =>
                      setRule(rule.id, { category: event.target.value })
                    }
                  />
                  <div className='ui-aa-num'>
                    <Unit
                      label='播放網址記住多久'
                      unit='分鐘'
                      hint='影片經過這個網站播時才用到，可填 1 到 1440'
                      min={1}
                      max={1440}
                      value={rule.minutes}
                      onChange={(minutes) => setRule(rule.id, { minutes })}
                    />
                  </div>
                </div>
                <List>
                  <Sw
                    name='播放中自動換新網址'
                    sub='有些網盤的網址 15 分鐘就會斷，開著會提早換掉'
                    checked={rule.refresh14m}
                    onChange={(refresh14m) => setRule(rule.id, { refresh14m })}
                  />
                  <Sw
                    name='影片經過這個網站再播'
                    sub='看的人連不到那台伺服器時才開，會用到主機流量'
                    checked={rule.proxyPlay}
                    onChange={(proxyPlay) => setRule(rule.id, { proxyPlay })}
                  />
                </List>
                <div>
                  <Btn
                    sm
                    kind='dt'
                    icon={Trash2}
                    onClick={() =>
                      set({ rules: rules.filter(({ id }) => id !== rule.id) })
                    }
                  >
                    移除這條
                  </Btn>
                </div>
              </Fold>
            );
          })}
          <div>
            <Btn
              sm
              icon={Plus}
              onClick={() =>
                set({
                  rules: [
                    ...rules,
                    {
                      id: nextId(rules),
                      path: '',
                      category: '',
                      refresh14m: false,
                      proxyPlay: false,
                      minutes: '60',
                      fresh: true,
                    },
                  ],
                })
              }
            >
              再加一條
            </Btn>
          </div>
        </div>
      </Sheet>
    </>
  );
};

const NetDiskConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = useMemo(
    () =>
      Object.fromEntries(
        NET_DISKS.map(({ key, empty }) => {
          const stored = (config?.NetDiskConfig?.[key] ?? {}) as DiskDraft;
          return [
            key,
            Object.fromEntries(
              Object.entries(empty).map(([name, blank]) => [
                name,
                stored[name] || blank,
              ])
            ),
          ];
        })
      ) as Record<DiskKey, DiskDraft>,
    [config]
  );
  const [edits, setEdits] = useState<Partial<Record<DiskKey, DiskDraft>>>({});
  const [checks, setChecks] = useState<Partial<Record<DiskKey, DiskCheck>>>({});
  const [checking, setChecking] = useState<DiskKey[]>([]);
  const [saving, setSaving] = useState(false);

  const draftOf = (key: DiskKey) => ({ ...saved[key], ...edits[key] });
  const dirty = NET_DISKS.filter(({ key }) =>
    Object.entries(edits[key] ?? {}).some(
      ([name, value]) => saved[key][name] !== value
    )
  );

  const check = async (disk: (typeof NET_DISKS)[number]) => {
    setChecking((prev) => [...prev, disk.key]);
    let result: DiskCheck;
    try {
      const response = await fetch('/api/admin/netdisk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'validate',
          provider: disk.provider,
          [disk.key]: draftOf(disk.key),
        }),
      });
      const data = await response.json().catch(() => ({}));
      result = {
        ok: response.ok,
        text: data.error || data.message || '伺服器沒有說原因',
      };
    } catch {
      result = { ok: false, text: '連不上伺服器，看看網路再試一次' };
    }
    setChecks((prev) => ({ ...prev, [disk.key]: result }));
    setChecking((prev) => prev.filter((key) => key !== disk.key));
    return result.ok;
  };

  const save = async () => {
    // 開放了、改過、又還沒檢查過的，先提醒
    const risky = dirty.filter(
      (disk) =>
        draftOf(disk.key).Enabled &&
        !checks[disk.key]?.ok &&
        disk.fields.some(
          ({ key }) => draftOf(disk.key)[key] !== saved[disk.key][key]
        )
    );
    if (risky.length) {
      const answer = await askBox({
        title: `${risky.map((disk) => disk.name).join('、')}還沒檢查`,
        text: '填錯的話，大家按「立即播放」會播不了。',
        yes: '先檢查再儲存',
        other: '直接儲存',
      });
      if (!answer) return;
      if (answer === true) {
        setSaving(true);
        const passed = await Promise.all(risky.map(check));
        setSaving(false);
        if (passed.includes(false)) {
          toast('有網盤檢查沒過，還沒儲存', { bad: true });
          return;
        }
      }
    }
    setSaving(true);
    const done = await postAdmin('/api/admin/netdisk', {
      action: 'save',
      ...Object.fromEntries(NET_DISKS.map(({ key }) => [key, draftOf(key)])),
    });
    if (done) {
      await refreshConfig();
      setEdits({});
      toast('已經儲存');
    }
    setSaving(false);
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            <span className='ui-num'>{NET_DISKS.length}</span> 個可以填，開了{' '}
            <span className='ui-num'>
              {NET_DISKS.filter(({ key }) => saved[key].Enabled).length}
            </span>{' '}
            個
          </>
        }
      />
      <div className='ui-ab-b'>
        <div className='ui-ab-2'>
          <div className='ui-ab-b'>
            {NET_DISKS.map((disk, index) => (
              <DiskFold
                key={disk.key}
                disk={disk}
                draft={draftOf(disk.key)}
                dirty={dirty.includes(disk)}
                check={checks[disk.key]}
                busy={checking.includes(disk.key)}
                open={index === 0}
                onChange={(patch) => {
                  setEdits((prev) => ({
                    ...prev,
                    [disk.key]: { ...prev[disk.key], ...patch },
                  }));
                  // 帳號或 Cookie 改了，剛才的檢查就不算數
                  if (disk.fields.some(({ key }) => key in patch)) {
                    setChecks((prev) => ({ ...prev, [disk.key]: undefined }));
                  }
                }}
                onCheck={() => check(disk)}
              />
            ))}
            <SaveBar
              changes={dirty.length}
              busy={saving}
              onSave={save}
              onReset={() => {
                setEdits({});
                setChecks({});
              }}
            />
          </div>
          <NetDiskGuide />
        </div>
      </div>
    </>
  );
};

type EmbySource = NonNullable<
  NonNullable<AdminConfig['EmbyConfig']>['Sources']
>[number];
type EmbyDraft = EmbySource & { login: 'key' | 'account' };

const testEmby = async (source: EmbySource) => {
  await sendJson('/api/admin/emby', {
    action: 'test',
    ServerURL: source.ServerURL,
    ApiKey: source.ApiKey,
    Username: source.Username,
    Password: source.Password,
    embyAuthorizationHeader: source.embyAuthorizationHeader,
  });
  return { title: '已連上' };
};

/** 換了登入方式，另一種填過的就清掉，伺服器才不會用錯 */
const embyOf = ({ login, ...source }: EmbyDraft): EmbySource =>
  login === 'key'
    ? { ...source, Username: '', Password: '' }
    : { ...source, ApiKey: '', UserId: '' };

// Emby 媒体库配置组件 - 多源管理版本
const EmbyConfigComponent = ({
  config,
  refreshConfig,
  owner,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
  owner: boolean;
}) => {
  const saved = config?.EmbyConfig;
  const sources: EmbySource[] =
    saved?.Sources ||
    // 舊版只能接一台，欄位直接放在最外層
    (saved?.ServerURL
      ? [
          {
            key: 'default',
            name: 'Emby',
            enabled: saved.Enabled || false,
            ServerURL: saved.ServerURL,
            ApiKey: saved.ApiKey,
            Username: saved.Username,
            Password: saved.Password,
            UserId: saved.UserId,
            embyAuthorizationHeader: saved.embyAuthorizationHeader,
            isDefault: true,
          },
        ]
      : []);
  const { busy, run } = useTask();
  const { results, check } = useChecks();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const editing = useEditing<EmbyDraft>();
  const source = editing.draft;
  const test = useTest(
    source ? JSON.stringify(embyOf(source)) : '',
    '連不上',
    HOST_HINT
  );
  const file = useRef<HTMLInputElement>(null);

  const checkSource = (item: EmbySource) =>
    void check(item.key, () => testEmby(item));

  const checkAll = useRef(() => sources.forEach(checkSource));
  useEffect(() => checkAll.current(), []);

  const save = async (next: EmbySource[]) => {
    await sendJson('/api/admin/config', {
      ...config,
      EmbyConfig: { Sources: next },
    });
  };

  const edit = (item: EmbySource) =>
    editing.open(
      { ...item, login: item.ApiKey || !item.Username ? 'key' : 'account' },
      sources.indexOf(item)
    );
  const add = () =>
    editing.open({
      key: '',
      name: '',
      enabled: true,
      ServerURL: '',
      ApiKey: '',
      Username: '',
      Password: '',
      UserId: '',
      isDefault: false,
      removeEmbyPrefix: false,
      appendMediaSourceId: false,
      transcodeMp4: false,
      proxyPlay: false,
      customUserAgent: '',
      embyAuthorizationHeader: '',
      login: 'key',
    });

  const saveSource = async () => {
    if (!source) return;
    const item = embyOf(source);
    const problem =
      !item.name || !item.key || !item.ServerURL
        ? '名稱、代號和伺服器網址都要填'
        : source.login === 'key' && !(item.ApiKey && item.UserId)
        ? '用 API 金鑰登入，金鑰和使用者 ID 都要填'
        : source.login === 'account' && !item.Username
        ? '用帳號密碼登入，要填帳號'
        : editing.at < 0 && sources.some((other) => other.key === item.key)
        ? `代號「${item.key}」已經有別台在用`
        : '';
    if (problem) {
      toast(problem, { bad: true });
      return;
    }
    if (!(await okToSave(editing.changed('ServerURL'), test.result))) return;
    await run('source', '沒有儲存成功', async () => {
      const next = [...sources];
      next[editing.at < 0 ? sources.length : editing.at] = item;
      await save(next);
      editing.done();
      toast(`已經儲存「${item.name}」`);
      checkSource(item);
      await refreshConfig();
    });
  };

  const toggle = (item: EmbySource) =>
    run(`on-${item.key}`, `「${item.name}」沒有改成功`, async () => {
      await save(
        sources.map((other) =>
          other.key === item.key ? { ...other, enabled: !item.enabled } : other
        )
      );
      await refreshConfig();
    });

  const enablePicked = (enabled: boolean) =>
    run('pick', '沒有改成功', async () => {
      await save(
        sources.map((item) =>
          picked.has(item.key) ? { ...item, enabled } : item
        )
      );
      setPicked(new Set());
      toast(`已經${enabled ? '啟用' : '停用'} ${picked.size} 台`);
      await refreshConfig();
    });

  const remove = async (items: EmbySource[]) => {
    const what =
      items.length === 1 ? `「${items[0].name}」` : ` ${items.length} 台 Emby`;
    const yes = await confirmBox({
      title:
        items.length === 1 ? `刪除 Emby${what}？` : `刪除選的${what}？`,
      text: `影庫裡會看不到${
        items.length === 1 ? '這一台' : '它們'
      }，網址和金鑰會一起刪掉。Emby 裡的影片不會動。只是暫時不用的話，停用就好。`,
      yes: '刪除 Emby',
      no: '先不要',
      danger: true,
    });
    if (!yes) return;
    await run('pick', '沒有刪除', async () => {
      await save(sources.filter((item) => !items.includes(item)));
      setPicked(new Set());
      toast(`已經刪除${what}`);
      await refreshConfig();
    });
  };

  const clearCache = () =>
    run('cache', '快取沒有清掉', async () => {
      await sendJson('/api/admin/emby', { action: 'clearCache' });
      toast('快取清好了，下次打開會重新抓');
    });

  const exportSources = () =>
    run('export', '沒有匯出', async () => {
      const response = await fetch('/api/admin/emby/export');
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `emby-config-${Date.now()}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast('設定檔下載好了，裡面有金鑰，不要傳給別人');
    });

  const importSources = async (chosen: File) => {
    let data: { Sources?: EmbySource[] };
    try {
      data = JSON.parse(await chosen.text());
    } catch {
      toast('這個檔案不是 Emby 設定檔', { bad: true });
      return;
    }
    const replaced = sources.filter((item) =>
      data?.Sources?.some?.((other) => other.key === item.key)
    );
    if (
      replaced.length &&
      !(await confirmBox({
        title: `取代現在的 ${replaced.length} 台？`,
        text: `檔案裡有代號一樣的：${replaced
          .map((item) => item.name)
          .join('、')}。匯入後會換成檔案裡的網址和金鑰，換不回來。`,
        yes: '匯入並取代',
        no: '先不要',
        danger: true,
      }))
    ) {
      return;
    }
    await run('import', '沒有匯入', async () => {
      await sendJson('/api/admin/emby/import', { data });
      toast('匯入好了');
      await refreshConfig();
      data.Sources?.forEach?.(checkSource);
    });
  };

  const broken = sources.filter(({ key }) => results[key]?.ok === false);
  const working = sources.filter(({ key }) => results[key]?.ok).length;
  const tested = sources.every(({ key }) => results[key]);

  return (
    <>
      <AdminHead
        sub={
          sources.length ? (
            <>
              接了 <span className='ui-num'>{sources.length}</span> 台，
              {tested ? (
                <>
                  <span className='ui-num'>{working}</span> 台連得上
                </>
              ) : (
                '正在看連不連得上'
              )}
              {'　'}
              <span className='ui-aa-nb'>開關撥了就生效</span>
            </>
          ) : (
            '接上自己的 Emby，影片會出現在私人影庫'
          )
        }
      >
        <Btn kind='p' icon={Plus} onClick={add}>
          新增 Emby
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        {sources.length ? (
          <div className='ui-ab-tb'>
            <Tbl
              head={['名稱', '代號', '狀態', '啟用', '']}
              picked={picked}
              onPick={setPicked}
              rows={sources.map((item) => {
                const result = results[item.key];
                return {
                  id: item.key,
                  label: item.name,
                  cells: [
                    <>
                      {item.name}
                      {item.isDefault && (
                        <>
                          {'　'}
                          <Badge kind='on'>預設</Badge>
                        </>
                      )}
                      <small className='ui-ab-u'>
                        {item.ServerURL.replace(/^https?:\/\//, '')}
                      </small>
                    </>,
                    <span key='key' className='ui-hide-m' translate='no'>
                      {item.key}
                    </span>,
                    result ? (
                      <Badge
                        kind={result.ok ? 'ok' : 'bad'}
                        icon={result.ok ? CircleCheck : CircleAlert}
                      >
                        {result.title}
                      </Badge>
                    ) : (
                      <span className='ui-dim'>檢查中</span>
                    ),
                    <RowSw
                      key='on'
                      label={`啟用${item.name}`}
                      checked={item.enabled !== (busy === `on-${item.key}`)}
                      disabled={!!busy}
                      onChange={() => void toggle(item)}
                    />,
                    <>
                      <Btn
                        sm
                        aria-label={`編輯${item.name}`}
                        onClick={() => edit(item)}
                      >
                        編輯
                      </Btn>
                      <More
                        name={item.name}
                        items={[
                          {
                            icon: PlugZap,
                            label: '測試連線',
                            onClick: () => checkSource(item),
                          },
                          {
                            icon: Trash2,
                            label: '刪除…',
                            danger: true,
                            disabled: !!busy,
                            onClick: () => void remove([item]),
                          },
                        ]}
                      />
                    </>,
                  ],
                };
              })}
            />
          </div>
        ) : (
          <Empty icon={Clapperboard} title='還沒有接 Emby'>
            按「新增 Emby」，填網址和金鑰就能用。
          </Empty>
        )}
        {broken.map((item) => (
          <Note
            key={item.key}
            kind='bad'
            title={`「${item.name}」連不上`}
            acts={
              <>
                <Btn sm onClick={() => checkSource(item)}>
                  重新測試
                </Btn>
                <Btn sm onClick={() => edit(item)}>
                  改網址
                </Btn>
                <Detail>{results[item.key]?.sub}</Detail>
              </>
            }
          >
            可能是那台沒開機，或網址改過。先確認它開著，再重新測試。
          </Note>
        ))}
        <List title='維護'>
          <Li
            icon={Eraser}
            name='清除快取'
            sub='封面或片名沒更新時用，會重新抓一次'
            onClick={() => void clearCache()}
          />
          {owner && (
            <Li
              icon={FileDown}
              name='匯出設定'
              sub='存成檔案，搬家或備份用。只有站長看得到'
              onClick={() => void exportSources()}
            />
          )}
          {owner && (
            <Li
              icon={FileUp}
              name='匯入設定'
              sub='代號一樣的會被取代，其他的會加進來。只有站長看得到'
              onClick={() => file.current?.click()}
            />
          )}
        </List>
        <input
          ref={file}
          type='file'
          accept='.json,application/json'
          hidden
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = '';
            if (chosen) void importSources(chosen);
          }}
        />
        <div className='ui-savebar ui-aa-pick'>
          <b>
            選了 <span className='ui-num'>{picked.size}</span> 台
          </b>
          <Btn
            sm
            className='ui-only-m'
            onClick={() => setPicked(new Set(sources.map(({ key }) => key)))}
          >
            全選
          </Btn>
          <Btn sm disabled={!!busy} onClick={() => void enablePicked(true)}>
            啟用
          </Btn>
          <Btn sm disabled={!!busy} onClick={() => void enablePicked(false)}>
            停用
          </Btn>
          <Btn
            sm
            kind='dt'
            disabled={!!busy}
            onClick={() =>
              void remove(sources.filter(({ key }) => picked.has(key)))
            }
          >
            刪除…
          </Btn>
          <Btn sm onClick={() => setPicked(new Set())}>
            取消選取
          </Btn>
        </div>
      </div>
      {source && (
        <Sheet
          open
          wide
          onClose={editing.close}
          title={editing.at < 0 ? '新增 Emby' : '編輯 Emby'}
          foot={
            <Btn
              kind='p'
              wide
              busy={busy === 'source'}
              onClick={() => void saveSource()}
            >
              儲存
            </Btn>
          }
        >
          <div className='ui-ab-b'>
            <div className='ui-ab-f ui-c2'>
              <Field
                label='名稱'
                placeholder='例如：客廳的 Emby'
                value={source.name}
                onChange={(event) => editing.set({ name: event.target.value })}
              />
              <Field
                label='代號'
                hint='英文、數字和底線，建立後不能改'
                placeholder='living'
                spellCheck={false}
                disabled={editing.at >= 0}
                value={source.key}
                onChange={(event) => editing.set({ key: event.target.value })}
              />
            </div>
            <div className='ui-ab-f'>
              <Field
                label='伺服器網址'
                type='url'
                placeholder='https://emby.example.com'
                value={source.ServerURL}
                onChange={(event) =>
                  editing.set({ ServerURL: event.target.value })
                }
              />
              <Pick
                label='怎麼登入'
                value={source.login}
                options={[
                  {
                    value: 'key',
                    label: 'API 金鑰',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Secret
                          label='API 金鑰'
                          hint='在 Emby 後台的「API 金鑰」新增'
                          value={source.ApiKey || ''}
                          onChange={(ApiKey) => editing.set({ ApiKey })}
                        />
                        <Field
                          label='使用者 ID'
                          hint='用哪個 Emby 使用者的影片庫'
                          spellCheck={false}
                          value={source.UserId || ''}
                          onChange={(event) =>
                            editing.set({ UserId: event.target.value })
                          }
                        />
                      </div>
                    ),
                  },
                  {
                    value: 'account',
                    label: '帳號密碼',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Field
                          label='帳號'
                          autoComplete='off'
                          value={source.Username || ''}
                          onChange={(event) =>
                            editing.set({ Username: event.target.value })
                          }
                        />
                        <Secret
                          label='密碼（沒設就不填）'
                          value={source.Password || ''}
                          onChange={(Password) => editing.set({ Password })}
                        />
                      </div>
                    ),
                  },
                ]}
                onChange={(login) => editing.set({ login })}
              />
            </div>
            <TestRow
              result={test.result}
              busy={test.busy}
              idleSub={
                source.ServerURL ? undefined : '填好網址和登入資料再按'
              }
              disabled={!source.ServerURL}
              onTest={() => void test.run(() => testEmby(embyOf(source)))}
            />
            <List>
              <Sw
                name='啟用這一台'
                sub='關掉後，影庫裡看不到它'
                checked={source.enabled}
                onChange={(enabled) => editing.set({ enabled })}
              />
            </List>
            <Fold title='進階' sub='播放方式、自訂標頭'>
              <p className='ui-dim'>影片打不開時才需要動這裡。</p>
              <List>
                <Sw
                  name='播放網址不要加 /emby'
                  sub='伺服器前面有反向代理時可能要開'
                  checked={!!source.removeEmbyPrefix}
                  onChange={(removeEmbyPrefix) =>
                    editing.set({ removeEmbyPrefix })
                  }
                />
                <Sw
                  name='播放網址加上 MediaSourceId'
                  sub='同一部片有好幾個版本卻播錯時打開'
                  checked={!!source.appendMediaSourceId}
                  onChange={(appendMediaSourceId) =>
                    editing.set({ appendMediaSourceId })
                  }
                />
                <Sw
                  name='一律轉成 mp4'
                  sub='瀏覽器放不出原始格式時用，比較吃伺服器'
                  checked={!!source.transcodeMp4}
                  onChange={(transcodeMp4) => editing.set({ transcodeMp4 })}
                />
                <Sw
                  name='影片經過這個網站再播'
                  sub='看的人連不到那台 Emby 時才開，會用到主機流量'
                  checked={!!source.proxyPlay}
                  onChange={(proxyPlay) => editing.set({ proxyPlay })}
                />
              </List>
              <div className='ui-ab-f ui-c2'>
                <Field
                  label='自訂 User-Agent'
                  hint='不填就照看的人用的瀏覽器'
                  placeholder='留空用預設'
                  spellCheck={false}
                  value={source.customUserAgent || ''}
                  onChange={(event) =>
                    editing.set({ customUserAgent: event.target.value })
                  }
                />
                <Field
                  label='自訂 X-Emby-Authorization'
                  hint='用帳號密碼登入時才有用'
                  placeholder='留空用預設'
                  spellCheck={false}
                  value={source.embyAuthorizationHeader || ''}
                  onChange={(event) =>
                    editing.set({
                      embyAuthorizationHeader: event.target.value,
                    })
                  }
                />
              </div>
            </Fold>
          </div>
        </Sheet>
      )}
    </>
  );
};

const nameList = (rows: { name: string }[]) =>
  rows.length > 3
    ? `${rows
        .slice(0, 3)
        .map((row) => row.name)
        .join('、')}等 ${rows.length} 個來源`
    : rows.map((row) => row.name).join('、');

// 视频源配置组件
const VideoSourceConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const params = useSearchParams();
  const only = params.get('p') || 'all';
  const openFirst = params.get('do');
  const [panel, setPanel] = useState<string | null>(null);
  const [editing, setEditing] = useState<DataSource | null>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!openFirst) return;
    setPanel(openFirst);
    // 打開過就拿掉，重新整理才不會又跳出來
    window.history.replaceState(null, '', '/admin?s=video');
  }, [openFirst]);

  const saved = useMemo(() => getAdminVideoSources(config), [config]);
  const {
    rows: sources,
    call,
    flip,
  } = useAdminRows(saved, (source) => source.key, '/api/admin/source', refreshConfig);
  const { check, failed, run, last, load, start } = useSourceCheck(saved);
  const results = check?.results ?? {};
  const special = new Set(config?.SpecialSourceApis || []);
  const checkable = sources.filter((s) => !isTVBoxBridgeSource(s.key));
  const inState = (state: string) =>
    sources.filter((s) =>
      state === 'off' ? s.disabled : results[s.key] === state
    );
  const bad = inState('bad');
  const empty = inState('empty');
  const off = inState('off');
  const checkedAt = check?.checkedAt ? whenText(check.checkedAt) : '';

  // 有問題的排最前面；檢查中先照舊的結果排，列才不會一直跳
  const rank = (source: DataSource) =>
    ({ bad: 0, empty: 1, ok: 2 }[results[source.key] ?? 'ok']);
  const word = query.trim().toLowerCase();
  const shown = (
    { bad, empty, off }[only] ??
    [...sources].sort((a, b) => rank(a) - rank(b))
  ).filter(
    (source) =>
      !word ||
      `${source.name}\n${source.key}\n${source.api}\n${source.detail ?? ''}`
        .toLowerCase()
        .includes(word)
  );
  // 只算看得到的，換了篩選就不會動到沒看見的來源
  const chosen = shown.filter((source) => picked.has(source.key));

  const showOnly = (value: string) =>
    window.history.replaceState(
      null,
      '',
      value === 'all' ? '/admin?s=video' : `/admin?s=video&p=${value}`
    );

  const turn = async (rows: DataSource[], on: boolean) => {
    const keys = rows.map((source) => source.key);
    const act = on ? 'batch_enable' : 'batch_disable';
    const undo = on ? 'batch_disable' : 'batch_enable';
    if (!(await call({ action: act, keys }))) return;
    toast(`${on ? '啟用' : '停用'}了 ${keys.length} 個來源`, {
      act: '復原',
      onAct: () => call({ action: undo, keys }),
    });
  };

  const removeChosen = async () => {
    const mine = chosen.filter((source) => source.from !== 'config');
    const bridge = chosen.filter((source) => isTVBoxBridgeSource(source.key));
    const file = chosen.filter(
      (source) => source.from === 'config' && !isTVBoxBridgeSource(source.key)
    );
    const kept = [
      file.length > 0 &&
        `${nameList(file)}寫在設定檔裡，不會刪；要刪請到設定檔改。`,
      bridge.length > 0 && `${nameList(bridge)}在 TVBox 橋接管理，不會刪。`,
    ]
      .filter(Boolean)
      .join('');
    if (!mine.length) {
      toast(kept, { bad: true });
      return;
    }
    const sure = await confirmBox({
      title: '刪除選取的來源？',
      text: `會刪除${nameList(mine)}，不能復原。${kept}`,
      yes: mine.length === 1 ? `刪除${mine[0].name}` : `刪除 ${mine.length} 個來源`,
      danger: true,
    });
    if (!sure) return;
    const keys = mine.map((source) => source.key);
    if (!(await call({ action: 'batch_delete', keys }, '沒有刪除成功'))) return;
    setPicked(new Set());
    toast(`已經刪除 ${keys.length} 個來源`);
  };

  const removeOne = async (source: DataSource) => {
    const sure = await confirmBox({
      title: `刪除「${source.name}」？`,
      text: '收藏和觀看紀錄會留著，但不能再從這個來源播放。這個動作不能復原。只是暫時不用的話，停用就好。',
      yes: '刪除這個來源',
      danger: true,
    });
    if (!sure) return;
    if (await call({ action: 'delete', key: source.key }, '沒有刪除成功')) {
      setEditing(null);
      toast(`已經刪除「${source.name}」`);
    }
  };

  const saveSource = async (draft: DataSource) => {
    const { key, name, api, detail } = draft;
    const action = editing ? 'update' : 'add';
    if (!(await call({ action, key, name, api, detail }))) return false;
    // 這兩個開關各有自己的動作，有改才送
    let switched = true;
    if (!!draft.proxyMode !== !!editing?.proxyMode) {
      switched = !!(await call({ action: 'toggle_proxy_mode', key }));
    }
    if (!!draft.disabled !== !!editing?.disabled) {
      const flipped = draft.disabled ? 'disable' : 'enable';
      switched = !!(await call({ action: flipped, key })) && switched;
    }
    if (editing && editing.api === api) {
      if (switched) toast('已經儲存');
    } else {
      toast(
        `${editing ? '網址改過了' : '新增好了'}，檢查一次才知道能不能用`,
        { act: '檢查來源', onAct: () => setPanel('check') }
      );
    }
    return true;
  };

  const badge = (source: DataSource) => {
    if (isTVBoxBridgeSource(source.key)) {
      return <span className='ui-dim'>不用檢查</span>;
    }
    const state = (run ?? results)[source.key];
    if (state === 'ok') {
      return (
        <Badge kind='ok' icon={Check}>
          可以用
        </Badge>
      );
    }
    if (state === 'bad') {
      return (
        <Badge kind='bad' icon={CircleAlert}>
          連不上
        </Badge>
      );
    }
    if (state === 'empty') {
      return (
        <Badge kind='warn' icon={SearchX}>
          搜不到
        </Badge>
      );
    }
    if (run) {
      return (
        <Badge kind='on' icon={LoaderCircle}>
          檢查中
        </Badge>
      );
    }
    const waiting = failed ? '讀不到結果' : check ? '還沒檢查' : '讀取中…';
    return <span className='ui-dim'>{waiting}</span>;
  };

  const row = (source: DataSource) => {
    const bridge = isTVBoxBridgeSource(source.key);
    const proxy = bridge ? (
      <span className='ui-dim'>不適用</span>
    ) : (
      <RowSw
        label={`${source.name}經由伺服器`}
        checked={!!source.proxyMode}
        onChange={(proxyMode) =>
          flip(
            source.key,
            { proxyMode },
            { action: 'toggle_proxy_mode', key: source.key }
          )
        }
      />
    );
    return {
      id: source.key,
      label: source.name,
      cells: [
        <>
          {source.name}
          {bridge && (
            <>
              {' '}
              <Badge>TVBox</Badge>
            </>
          )}
          {special.has(source.key) && (
            <>
              {' '}
              <Badge>特殊</Badge>
            </>
          )}
          <small className='ui-aa-s'>
            代號 <span translate='no'>{source.key}</span>
          </small>
        </>,
        <span key='api' className='ui-hide-m ui-aa-u' translate='no'>
          {bridge ? 'TVBox 橋接' : source.api.replace(/^https?:\/\//, '')}
        </span>,
        badge(source),
        // 手機的卡片放不下，能編輯的來源改到編輯面板裡開
        source.from === 'config' && !bridge ? (
          proxy
        ) : (
          <span className='ui-hide-m'>{proxy}</span>
        ),
        <RowSw
          key='on'
          label={`啟用${source.name}`}
          checked={!source.disabled}
          onChange={(on) =>
            flip(
              source.key,
              { disabled: !on },
              { action: on ? 'enable' : 'disable', key: source.key }
            )
          }
        />,
        source.from === 'config' ? (
          <Btn
            sm
            kind='q'
            className='ui-aa-lnk'
            href={bridge ? '/admin?s=tvbox' : '/admin?s=file'}
          >
            {bridge ? '在橋接改' : '在設定檔改'}
          </Btn>
        ) : (
          <Btn
            sm
            aria-label={`編輯「${source.name}」`}
            onClick={() => setEditing(source)}
          >
            編輯
          </Btn>
        ),
      ],
    };
  };

  const nothing: Record<string, [string, string]> = {
    bad: ['沒有連不上的來源', '上次檢查時，每個來源都有回應。'],
    empty: ['沒有搜不到的來源', '上次檢查時，連得上的來源都找得到那部片。'],
    off: ['沒有停用的來源', '每個來源都開著。'],
  };
  const unchecked = !word && only !== 'off' && !check?.checkedAt;

  return (
    <>
      <AdminHead
        sub={
          <>
            <span className='ui-num'>{sources.length}</span> 個來源，
            <span className='ui-num'>{sources.length - off.length}</span> 個啟用
            {check && (
              <>
                {'　'}
                <span className='ui-aa-nb'>
                  {checkedAt ? `${checkedAt} 檢查過` : '還沒檢查過'}
                </span>
              </>
            )}
            {'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn
          kind='p'
          icon={Activity}
          busy={!!run}
          disabled={!checkable.length}
          onClick={() => setPanel('check')}
        >
          檢查來源
        </Btn>
        <Btn icon={Plus} onClick={() => setPanel('new')}>
          新增來源
        </Btn>
        <Btn icon={Ellipsis} onClick={() => setPanel('more')}>
          更多
        </Btn>
      </AdminHead>

      {failed && !run && (
        <div className='ui-aa-run'>
          <Note
            kind='bad'
            title='讀不到上次的檢查結果'
            acts={
              <Btn sm icon={RefreshCw} onClick={load}>
                再試一次
              </Btn>
            }
          >
            來源還是可以照常修改，只是不知道哪些連不上。
          </Note>
        </div>
      )}
      {last && !run && (
        <div className='ui-aa-run'>
          {last.broken ? (
            <Note
              kind='bad'
              title='檢查到一半斷線了'
              acts={
                <Btn sm icon={RefreshCw} onClick={() => start(last.title)}>
                  再檢查一次
                </Btn>
              }
            >
              這次的結果沒有存，下面還是上一次的。
            </Note>
          ) : (
            <Note
              kind='ok'
              title={`檢查完了，${Object.keys(results).length} 個裡有 ${
                inState('ok').length
              } 個可以用`}
              acts={
                bad.some((source) => !source.disabled) && (
                  <Btn
                    sm
                    onClick={() =>
                      turn(
                        bad.filter((source) => !source.disabled),
                        false
                      )
                    }
                  >
                    停用連不上的來源
                  </Btn>
                )
              }
            >
              {bad.length + empty.length > 0 &&
                `${[
                  bad.length > 0 && `${bad.length} 個連不上`,
                  empty.length > 0 &&
                    `${empty.length} 個搜不到「${last.title}」`,
                ]
                  .filter(Boolean)
                  .join('，')}，都排在最前面。`}
            </Note>
          )}
        </div>
      )}
      {run && (
        <div className='ui-aa-run' role='status'>
          <b>
            <span className='ui-num'>{checkable.length}</span> 個來源，
            <span className='ui-num'>{Object.keys(run).length}</span> 個有結果了
          </b>
          <Bar
            value={Object.keys(run).length / checkable.length}
            label='檢查進度'
          />
          <small>
            全部一起檢查，每個最多等 10
            秒。先別離開這一頁，檢查完會自動換成結果。
          </small>
        </div>
      )}

      {sources.length === 0 ? (
        <Empty
          icon={Video}
          title='還沒有影片來源'
          acts={
            <>
              <Btn icon={Plus} onClick={() => setPanel('new')}>
                新增來源
              </Btn>
              <Btn href='/admin?s=file'>去設定檔貼上一整份</Btn>
            </>
          }
        >
          要有來源，才搜尋得到影片。可以一個一個加，或在設定檔一次貼上全部。
        </Empty>
      ) : (
        <>
          <div className='ui-aa-bar'>
            <Field
              type='search'
              icon={Search}
              value={query}
              placeholder='用名稱或網址找'
              aria-label='用名稱或網址找'
              onChange={(event) => setQuery(event.target.value)}
            />
            <ScrollRow>
              {(
                [
                  ['all', '全部', sources.length],
                  ['bad', '連不上', bad.length],
                  ['empty', '搜不到', empty.length],
                  ['off', '已停用', off.length],
                ] as const
              ).map(([value, label, count]) => (
                <Chip
                  key={value}
                  on={only === value}
                  count={count}
                  onClick={() => showOnly(value)}
                >
                  {label}
                </Chip>
              ))}
            </ScrollRow>
          </div>

          {shown.length > 0 ? (
            <Tbl
              head={['來源', '網址', '檢查結果', '經由伺服器', '啟用', '']}
              rows={shown.map(row)}
              picked={picked}
              onPick={setPicked}
            />
          ) : (
            <Empty
              icon={SearchX}
              title={
                word
                  ? `找不到「${query.trim()}」`
                  : unchecked
                  ? '還沒檢查過'
                  : nothing[only]?.[0] ?? '沒有來源'
              }
              acts={
                unchecked ? (
                  <Btn
                    icon={Activity}
                    disabled={!!run}
                    onClick={() => setPanel('check')}
                  >
                    檢查來源
                  </Btn>
                ) : (
                  <Btn
                    onClick={() => {
                      setQuery('');
                      showOnly('all');
                    }}
                  >
                    看全部來源
                  </Btn>
                )
              }
            >
              {word
                ? '名稱、代號和網址都沒有這幾個字。'
                : unchecked
                ? '檢查一次，才知道哪些來源連不上。'
                : nothing[only]?.[1]}
            </Empty>
          )}

          {shown.length > 0 && (only === 'all' || only === 'empty') && (
            <p className='ui-dim ui-aa-tip'>
              「搜不到」不一定是壞掉，也可能剛好沒有那部片。換一個片名再檢查一次。
            </p>
          )}
          {shown.length > 0 && only !== 'empty' && (
            <p className='ui-dim ui-aa-tip'>
              「經由伺服器」打開後，影片由伺服器轉送：瀏覽器直接播不了時用，比較耗流量。勾選幾個來源，就能一起啟用、停用或刪除。
            </p>
          )}
        </>
      )}

      {chosen.length > 0 && (
        <div className='ui-savebar ui-aa-pick'>
          <b role='status'>
            選了 <span className='ui-num'>{chosen.length}</span> 個
          </b>
          <Btn
            sm
            className='ui-only-m'
            onClick={() => setPicked(new Set(shown.map((s) => s.key)))}
          >
            全選
          </Btn>
          <Btn sm onClick={() => turn(chosen, true)}>
            啟用
          </Btn>
          <Btn sm onClick={() => turn(chosen, false)}>
            停用
          </Btn>
          <Btn sm kind='dt' onClick={removeChosen}>
            刪除…
          </Btn>
          <Btn sm onClick={() => setPicked(new Set())}>
            取消選取
          </Btn>
        </div>
      )}

      {panel === 'check' && checkable.length > 0 && !run && (
        <CheckSheet
          total={sources.length}
          checkable={checkable.length}
          onStart={start}
          onClose={() => setPanel(null)}
        />
      )}
      {(editing || panel === 'new') && (
        <SourceSheet
          source={editing ?? undefined}
          badAt={
            editing && results[editing.key] === 'bad' ? checkedAt : undefined
          }
          onSave={saveSource}
          onDelete={editing ? () => removeOne(editing) : undefined}
          onClose={() => {
            setEditing(null);
            setPanel((now) => (now === 'new' ? null : now));
          }}
        />
      )}
      {panel === 'weight' && (
        <WeightSheet
          sources={sources}
          onSave={async (weights) => {
            const order = weights.map(({ key }) => key);
            const done = await call({
              action: 'batch_update_weights',
              weights,
              order,
            });
            if (done) toast('已經儲存新的順序');
            return !!done;
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'special' && (
        <SpecialSheet
          sources={sources}
          value={config?.SpecialSourceApis || []}
          onSave={async (keys) => {
            const done = await call({ action: 'set_special_sources', keys });
            if (done) toast('已經儲存');
            return !!done;
          }}
          onClose={() => setPanel(null)}
        />
      )}
      <Sheet
        open={panel === 'more'}
        onClose={() => setPanel(null)}
        title='更多'
      >
        <List>
          <Li
            icon={ListOrdered}
            name='調整先後順序'
            sub='搜尋結果誰排前面、先播哪個來源'
            disabled={!sources.length}
            onClick={() => setPanel('weight')}
          />
          <Li
            icon={EyeOff}
            name='特殊來源'
            sub='不出現在一般搜尋的來源'
            disabled={!sources.length}
            right={
              <>
                <span className='ui-val ui-num'>{special.size} 個</span>
                <ChevronRight className='ui-ic ui-chev' aria-hidden />
              </>
            }
            onClick={() => setPanel('special')}
          />
        </List>
        <List title='一次改全部'>
          {(
            [
              [CheckCircle, '全部啟用', '', off, true, '個停用中'],
              [
                CirclePause,
                '停用連不上的來源',
                '照上次檢查的結果',
                bad.filter((source) => !source.disabled),
                false,
                '個',
              ],
              [
                CirclePause,
                '停用搜不到的來源',
                '照上次檢查的結果',
                empty.filter((source) => !source.disabled),
                false,
                '個',
              ],
            ] as const
          ).map(([icon, name, sub, rows, on, unit]) => (
            <Li
              key={name}
              icon={icon}
              name={name}
              sub={!on && !check?.checkedAt ? '要先檢查過來源' : sub}
              disabled={!rows.length}
              right={
                <span className='ui-val ui-num'>
                  {rows.length} {unit}
                </span>
              }
              onClick={() => {
                setPanel(null);
                turn([...rows], on);
              }}
            />
          ))}
        </List>
      </Sheet>
    </>
  );
};

// 分类配置组件
const CategoryConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useMemo(() => config?.CustomCategories || [], [config]);
  const idOf = (category: CustomCategory) =>
    `${category.query}:${category.type}`;
  const { rows, call, flip } = useAdminRows(
    saved,
    idOf,
    '/api/admin/category',
    refreshConfig
  );
  const { sorted, moved, move, reset } = useOrder(rows, idOf);

  const remove = async (category: CustomCategory, name: string) => {
    const sure = await confirmBox({
      title: `刪除「${name}」分類？`,
      text: '「自訂片單」頁會少掉這一類。只是暫時不用的話，關掉就好。',
      yes: '刪除分類',
      danger: true,
    });
    if (!sure) return;
    const { query, type } = category;
    if (await call({ action: 'delete', query, type }, '沒有刪除成功')) {
      toast(`已經刪除「${name}」`);
    }
  };

  const row = (category: CustomCategory, index: number) => {
    const name = category.name || category.query;
    const type = CATEGORY_TYPES.find((item) => item.value === category.type)
      ?.label;
    return {
      id: idOf(category),
      cells: [
        <span key='name' className='ui-ab-gr'>
          <Grip name={name} />
          <span>
            {name}
            <small className='ui-only-m'>
              {type}
              {'　'}關鍵字「{category.query}」
            </small>
          </span>
        </span>,
        <span key='type' className='ui-hide-m'>
          {type}
        </span>,
        <span key='query' className='ui-hide-m'>
          {category.query}
        </span>,
        <RowSw
          key='on'
          label={`開放「${name}」`}
          checked={!category.disabled}
          onChange={(on) =>
            flip(
              idOf(category),
              { disabled: !on },
              {
                action: on ? 'enable' : 'disable',
                query: category.query,
                type: category.type,
              }
            )
          }
        />,
        <RowMenu key='more' name={name}>
          <button
            type='button'
            disabled={index === 0}
            onClick={() => move(index, index - 1)}
          >
            <ArrowUp className='ui-ic' aria-hidden />
            往上移
          </button>
          <button
            type='button'
            disabled={index === sorted.length - 1}
            onClick={() => move(index, index + 1)}
          >
            <ArrowDown className='ui-ic' aria-hidden />
            往下移
          </button>
          {category.from !== 'config' && (
            <button type='button' onClick={() => remove(category, name)}>
              <Trash2 className='ui-ic' aria-hidden />
              刪除…
            </button>
          )}
        </RowMenu>,
      ],
    };
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            這裡加的分類會出現在「自訂片單」頁{'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn icon={Plus} onClick={() => setAdding(true)}>
          新增分類
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        {sorted.length > 0 ? (
          <>
            <SortTbl
              head={['名稱', '類型', '搜尋的關鍵字', '開放', '']}
              rows={sorted.map(row)}
              onMove={move}
            />
            <p className='ui-dim'>
              按住名稱左邊的點，就能拖曳換順序，換好按「儲存順序」。寫在設定檔裡的分類不能刪，只能關掉。
            </p>
            <SaveBar
              changes={moved}
              save='儲存順序'
              busy={saving}
              onReset={reset}
              onSave={async () => {
                setSaving(true);
                const order = sorted.map(idOf);
                if (await call({ action: 'sort', order })) {
                  reset();
                  toast('已經儲存新的順序');
                }
                setSaving(false);
              }}
            />
          </>
        ) : (
          <Empty
            icon={Tags}
            title='還沒有自己加的分類'
            acts={
              <Btn icon={Plus} onClick={() => setAdding(true)}>
                新增分類
              </Btn>
            }
          >
            加一個分類，「自訂片單」頁就會照關鍵字列出豆瓣上的片。
          </Empty>
        )}
      </div>
      {adding && (
        <CategorySheet
          onSave={async (draft) => {
            const done = await call({ action: 'add', ...draft });
            if (done) toast('新增好了');
            return !!done;
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
};

const SCRIPT_STEPS = [
  { value: 'getSources', label: '列出來源', payload: {} },
  {
    value: 'search',
    label: '搜尋',
    payload: { keyword: '凡人修仙传', page: 1, sourceId: 'main' },
  },
  { value: 'recommend', label: '推薦', payload: { page: 1 } },
  {
    value: 'detail',
    label: '詳情',
    payload: { id: 'demo-id', sourceId: 'main' },
  },
  {
    value: 'resolvePlayUrl',
    label: '拿播放網址',
    payload: {
      sourceId: 'main',
      playUrl: 'https://example.com/video.m3u8',
      episodeIndex: 0,
    },
  },
];

interface ScriptHit {
  title?: string;
  name?: string;
}

interface ScriptTest {
  ok: boolean;
  durationMs?: number;
  logs?: string[];
  error?: string;
  /** 每一步回的東西不一樣，有清單的才數得出幾筆 */
  result?: ScriptHit[] | { list?: ScriptHit[] };
}

const VideoSourceScriptLab = () => {
  const router = useRouter();
  const wanted = useSearchParams().get('id');
  const [data, setData] = useState<{
    items: StandaloneSourceScript[];
    template: string;
  } | null>(null);
  const [failed, setFailed] = useState('');
  const [draft, setDraft] = useState<Partial<StandaloneSourceScript>>({});
  const [busy, setBusy] = useState('');
  const [more, setMore] = useState(false);
  const [step, setStep] = useState(SCRIPT_STEPS[0].value);
  const [payload, setPayload] = useState('{}');
  const [test, setTest] = useState<ScriptTest | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const load = async () => {
    try {
      const response = await fetch('/api/admin/source-script', {
        cache: 'no-store',
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || '伺服器沒有回應');
      setData({ items: body.items || [], template: body.template || '' });
      setFailed('');
      return true;
    } catch (error) {
      setFailed((error as Error).message);
      return false;
    }
  };
  useEffect(() => {
    load();
  }, []);

  const scripts = data?.items ?? [];
  const current =
    wanted === 'new'
      ? undefined
      : scripts.find((item) => item.id === wanted) ?? scripts[0];
  const saved = {
    key: current?.key ?? '',
    name: current?.name ?? '',
    description: current?.description ?? '',
    code: current?.code ?? data?.template ?? '',
  };
  const editor = { ...saved, ...draft };
  const changes = (['key', 'name', 'description', 'code'] as const).filter(
    (field) => editor[field] !== saved[field]
  ).length;

  // 換到別支腳本，沒存的內容和測試結果都不帶過去
  const editing = current?.id ?? 'new';
  const [shown, setShown] = useState(editing);
  if (shown !== editing) {
    setShown(editing);
    setDraft({});
    setTest(null);
  }

  const send = async (
    name: string,
    body: Record<string, unknown>,
    failed?: string
  ) => {
    setBusy(name);
    const done = await postAdmin('/api/admin/source-script', body, failed);
    if (done) await load();
    setBusy('');
    return done;
  };
  const go = (id: string) => router.replace(`/admin?s=script&id=${id}`);

  const save = async () => {
    if (!editor.key.trim() || !editor.name.trim() || !editor.code.trim()) {
      toast('名稱、代號和程式都要填', { bad: true });
      return;
    }
    const done = await send('save', {
      action: 'save',
      id: current?.id,
      ...editor,
      enabled: current?.enabled ?? true,
    });
    if (!done) return;
    setDraft({});
    toast('已經儲存');
    if (!current) go(done.item.id);
  };

  const importFile = async (file: File) => {
    let items;
    try {
      const parsed = JSON.parse(await file.text());
      items = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      toast('這個檔案不是 JSON，沒有匯入', { bad: true });
      return;
    }
    const done = await send(
      'import',
      { action: 'import', items },
      '沒有匯入成功'
    );
    if (!done) return;
    toast(`匯入了 ${done.items.length} 支腳本`);
    if (done.items[0]) go(done.items[0].id);
  };

  const exportFile = () => {
    const { key, name, description, code } = editor;
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { key, name, description, code, enabled: current?.enabled ?? true },
            null,
            2
          ),
        ],
        { type: 'application/json' }
      )
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `${key}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const remove = async () => {
    if (!current) return;
    const sure = await confirmBox({
      title: `刪除「${current.name}」腳本？`,
      text: '程式會一起刪掉，不能復原。想留著可以先匯出。',
      yes: '刪除腳本',
      danger: true,
    });
    if (!sure) return;
    if (
      await send(
        'delete',
        { action: 'delete', id: current.id },
        '沒有刪除成功'
      )
    ) {
      setDraft({});
      router.replace('/admin?s=script');
      toast(`已經刪除「${current.name}」`);
    }
  };

  const runTest = async () => {
    let input;
    try {
      input = payload.trim() ? JSON.parse(payload) : {};
    } catch {
      setTest({ ok: false, error: '「傳進去的資料」不是正確的 JSON。' });
      return;
    }
    setBusy('test');
    try {
      const response = await fetch('/api/admin/source-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test',
          key: editor.key || 'test-script',
          name: editor.name || '测试脚本',
          code: editor.code,
          hook: step,
          payload: input,
        }),
      });
      setTest(await response.json());
    } catch {
      setTest({ ok: false, error: '連不上伺服器，看看網路再試一次。' });
    }
    setBusy('');
  };
  const found = Array.isArray(test?.result) ? test?.result : test?.result?.list;

  const actions = (
    <>
      <Btn icon={Plus} href='/admin?s=script&id=new'>
        新增腳本
      </Btn>
      <Btn icon={Ellipsis} onClick={() => setMore(true)}>
        更多
      </Btn>
    </>
  );
  const empty = data && !scripts.length && wanted !== 'new';

  return (
    <>
      <AdminHead sub='網站沒有搜尋網址時，用一段程式把它變成來源'>
        {data && !empty && actions}
      </AdminHead>
      <input
        ref={picker}
        type='file'
        accept='application/json,.json'
        hidden
        aria-label='選擇要匯入的 JSON 檔'
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) importFile(file);
        }}
      />

      {failed && (
        <div className='ui-aa-run'>
          <Note
            kind='bad'
            title='讀不到腳本'
            acts={
              <Btn sm icon={RefreshCw} onClick={load}>
                再試一次
              </Btn>
            }
          >
            {failed}
          </Note>
        </div>
      )}
      {!data && !failed && (
        <>
          <p className='ui-dim' role='status'>
            正在讀取腳本
          </p>
          <div className='ui-list ui-aa-sk' aria-hidden>
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className='ui-li'>
                <i />
              </div>
            ))}
          </div>
        </>
      )}
      {empty && (
        <Empty
          icon={FileCode}
          title='還沒有腳本'
          acts={
            <>
              <Btn kind='p' icon={Plus} href='/admin?s=script&id=new'>
                新增腳本
              </Btn>
              <Btn
                icon={Upload}
                busy={busy === 'import'}
                onClick={() => picker.current?.click()}
              >
                匯入 JSON 檔
              </Btn>
            </>
          }
        >
          大部分來源在「影片來源」填網址就能用。沒有搜尋網址的網站，才需要寫腳本。
        </Empty>
      )}

      {data && !empty && (
        <Split
          label='腳本'
          value={editing}
          items={[
            ...(current
              ? []
              : [
                  {
                    value: 'new',
                    label: '新的腳本',
                    href: '/admin?s=script&id=new',
                    icon: FileCode,
                  },
                ]),
            ...scripts.map((item) => ({
              value: item.id,
              label: `${item.name}${item.enabled ? '' : '　停用'}`,
              href: `/admin?s=script&id=${item.id}`,
              icon: FileCode,
            })),
          ]}
        >
          {current && (
            <List>
              <Sw
                name='啟用這支腳本'
                sub={`上次更新 ${whenText(current.updatedAt)}\u3000撥了就生效`}
                checked={current.enabled}
                disabled={busy === 'toggle'}
                onChange={() =>
                  send('toggle', { action: 'toggle_enabled', id: current.id })
                }
              />
            </List>
          )}
          <div className={current ? 'ui-aa-gap ui-aa-form' : 'ui-aa-form'}>
            <Field
              label='名稱'
              value={editor.name}
              placeholder='例：夜班片庫'
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
            <Field
              label='代號'
              value={editor.key}
              placeholder='例：night'
              autoCapitalize='none'
              hint='英文或數字，不能和別的腳本重複'
              onChange={(event) =>
                setDraft({ ...draft, key: event.target.value })
              }
            />
            <div className='ui-aa-full'>
              <Field
                label='說明（選填）'
                value={editor.description}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
              />
            </div>
          </div>
          <div className='ui-aa-gap'>
            <Area
              label='程式'
              className='ui-ab-code'
              rows={15}
              wrap='off'
              spellCheck={false}
              autoCapitalize='none'
              translate='no'
              value={editor.code}
              onChange={(event) =>
                setDraft({ ...draft, code: event.target.value })
              }
            />
          </div>
          <SaveBar
            changes={changes}
            save='儲存腳本'
            busy={busy === 'save'}
            onSave={save}
            onReset={() => setDraft({})}
          />
          <Sec title='測試'>
            <div className='ui-aa-form'>
              <div className='ui-fd'>
                <span className='ui-fd-l'>要試哪一步</span>
                <Sel
                  label='要試哪一步'
                  value={step}
                  options={SCRIPT_STEPS}
                  onChange={(value) => {
                    setStep(value);
                    setTest(null);
                    setPayload(
                      JSON.stringify(
                        SCRIPT_STEPS.find((item) => item.value === value)
                          ?.payload,
                        null,
                        2
                      )
                    );
                  }}
                />
                <small>用上面還沒儲存的程式也能試。</small>
              </div>
              <Area
                label='傳進去的資料'
                rows={4}
                spellCheck={false}
                autoCapitalize='none'
                translate='no'
                hint='JSON 格式。有好幾條線路時加上 sourceId'
                value={payload}
                onChange={(event) => setPayload(event.target.value)}
              />
            </div>
            <div className='ui-acts'>
              <Btn
                icon={Play}
                busy={busy === 'test'}
                disabled={!editor.code.trim()}
                onClick={runTest}
              >
                執行測試
              </Btn>
            </div>
            {test && (
              <div className='ui-aa-gap ui-stack'>
                <Note
                  kind={test.ok ? 'ok' : 'bad'}
                  title={
                    test.ok
                      ? `${
                          found ? `找到 ${found.length} 筆，` : '測試成功，'
                        }花了 ${((test.durationMs ?? 0) / 1000).toFixed(1)} 秒`
                      : '測試沒有成功'
                  }
                >
                  {test.ok
                    ? found
                        ?.slice(0, 5)
                        .map((item) => item?.title || item?.name)
                        .filter(Boolean)
                        .join('、')
                    : test.error || '伺服器沒有說原因。'}
                </Note>
                <Fold title='完整結果和紀錄'>
                  <pre className='ui-aa-pre-t' translate='no'>
                    {JSON.stringify(test, null, 2)}
                  </pre>
                </Fold>
              </div>
            )}
          </Sec>
        </Split>
      )}

      <Sheet open={more} onClose={() => setMore(false)} title='更多'>
        <List>
          <Li
            icon={Upload}
            name='匯入 JSON 檔'
            sub='一次可以匯入好幾支'
            onClick={() => {
              setMore(false);
              picker.current?.click();
            }}
          />
          {editor.key && editor.name && editor.code && (
            <Li
              icon={Download}
              name={`匯出「${editor.name}」`}
              onClick={() => {
                setMore(false);
                exportFile();
              }}
            />
          )}
          <Li
            icon={RefreshCw}
            name='重新整理腳本清單'
            onClick={async () => {
              setMore(false);
              if (await load()) toast('已經重新整理');
            }}
          />
        </List>
        <List title='這支腳本'>
          <Li
            icon={Eraser}
            name='清空編輯區'
            sub={
              current ? '已經儲存的版本不受影響' : '換回剛新增時的範本'
            }
            onClick={() => {
              setMore(false);
              setDraft({
                key: '',
                name: '',
                description: '',
                code: data?.template ?? '',
              });
            }}
          />
          {current && (
            <Li
              icon={Trash2}
              name={<span className='ui-bad-t'>刪除「{current.name}」…</span>}
              onClick={() => {
                setMore(false);
                remove();
              }}
            />
          )}
        </List>
      </Sheet>
    </>
  );
};

// 新增配置文件组件
const ConfigFileComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [configContent, setConfigContent] = useState('');
  const [subscriptionUrl, setSubscriptionUrl] = useState('');
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [lastCheckTime, setLastCheckTime] = useState<string>('');
  const [subscriptionProxy, setSubscriptionProxy] = useState('');

  useEffect(() => {
    if (config?.ConfigFile) {
      setConfigContent(config.ConfigFile);
    }
    if (config?.ConfigSubscribtion) {
      setSubscriptionUrl(config.ConfigSubscribtion.URL);
      setAutoUpdate(config.ConfigSubscribtion.AutoUpdate);
      setLastCheckTime(config.ConfigSubscribtion.LastCheck || '');
      setSubscriptionProxy(config.ConfigSubscribtion.Proxy || '');
    }
  }, [config]);

  // 拉取订阅配置
  const handleFetchConfig = async () => {
    if (!subscriptionUrl.trim()) {
      showError('请输入订阅URL', showAlert);
      return;
    }

    await withLoading('fetchConfig', async () => {
      try {
        const resp = await fetch('/api/admin/config_subscription/fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: subscriptionUrl,
            proxy: subscriptionProxy,
          }),
        });

        if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          throw new Error(data.error || `拉取失败: ${resp.status}`);
        }

        const data = await resp.json();
        if (data.configContent) {
          setConfigContent(data.configContent);
          // 更新本地配置的最后检查时间
          const currentTime = new Date().toISOString();
          setLastCheckTime(currentTime);
          showSuccess('配置拉取成功', showAlert);
        } else {
          showError('拉取失败：未获取到配置内容', showAlert);
        }
      } catch (err) {
        showError(err instanceof Error ? err.message : '拉取失败', showAlert);
        throw err;
      }
    });
  };

  // 处理文件上传
  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // 检查文件类型
    if (!file.name.toLowerCase().endsWith('.json')) {
      showError('请上传JSON格式的文件', showAlert);
      return;
    }

    await withLoading('uploadConfig', async () => {
      try {
        const fileContent = await file.text();

        // 验证JSON格式
        let parsedConfig;
        try {
          parsedConfig = JSON.parse(fileContent);
        } catch (parseError) {
          showError('JSON格式错误，请检查文件内容', showAlert);
          return;
        }

        // 检查是否包含api_site字段
        if (!parsedConfig.api_site) {
          showError('配置文件必须包含api_site字段', showAlert);
          return;
        }

        // 根据api字段进行去重
        const existingConfig = configContent
          ? JSON.parse(configContent)
          : { api_site: {} };
        const existingApis = new Set();

        // 收集现有配置中的所有api
        Object.values(existingConfig.api_site || {}).forEach((site: any) => {
          if (site.api) {
            existingApis.add(site.api);
          }
        });

        // 合并新配置，去重处理
        const mergedApiSite = { ...existingConfig.api_site };
        let duplicateCount = 0;

        Object.entries(parsedConfig.api_site || {}).forEach(
          ([key, site]: [string, any]) => {
            if (site.api && existingApis.has(site.api)) {
              duplicateCount++;
              // 跳过重复的api
              return;
            }
            mergedApiSite[key] = site;
          }
        );

        const mergedConfig = {
          ...parsedConfig,
          api_site: mergedApiSite,
        };

        // 更新配置内容
        setConfigContent(JSON.stringify(mergedConfig, null, 2));

        const message =
          duplicateCount > 0
            ? `配置上传成功，跳过了 ${duplicateCount} 个重复的API`
            : '配置上传成功';
        showSuccess(message, showAlert);
      } catch (err) {
        showError(
          err instanceof Error ? err.message : '文件上传失败',
          showAlert
        );
        throw err;
      }
    });

    // 清空文件输入
    event.target.value = '';
  };

  // 保存配置文件
  const handleSave = async () => {
    await withLoading('saveConfig', async () => {
      try {
        const resp = await fetch('/api/admin/config_file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            configFile: configContent,
            subscriptionUrl,
            autoUpdate,
            lastCheckTime: lastCheckTime || new Date().toISOString(),
            proxy: subscriptionProxy,
          }),
        });

        if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          throw new Error(data.error || `保存失败: ${resp.status}`);
        }

        showSuccess('配置文件保存成功', showAlert);
        await refreshConfig();
      } catch (err) {
        showError(err instanceof Error ? err.message : '保存失败', showAlert);
        throw err;
      }
    });
  };

  if (!config) {
    return (
      <div className='text-center text-gray-500 dark:text-gray-400'>
        加载中...
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      {/* 配置订阅区域 */}
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700 shadow-sm'>
        <div className='flex items-center justify-between mb-6'>
          <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
            配置订阅
          </h3>
          <div className='text-sm text-gray-500 dark:text-gray-400 px-3 py-1.5 rounded-full'>
            最后更新:{' '}
            {lastCheckTime
              ? new Date(lastCheckTime).toLocaleString('zh-CN')
              : '从未更新'}
          </div>
        </div>

        <div className='space-y-6'>
          {/* 订阅URL输入 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3'>
              订阅URL
            </label>
            <input
              type='url'
              value={subscriptionUrl}
              onChange={(e) => setSubscriptionUrl(e.target.value)}
              placeholder='https://example.com/config.json'
              disabled={false}
              className='w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all duration-200 shadow-sm hover:border-gray-400 dark:hover:border-gray-500'
            />
            <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
              输入配置文件的订阅地址，要求 JSON 格式，且使用 Base58 编码
            </p>
          </div>

          {/* 拉取配置代理 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3'>
              拉取配置代理
            </label>
            <input
              type='text'
              value={subscriptionProxy}
              onChange={(e) => setSubscriptionProxy(e.target.value)}
              placeholder='http://127.0.0.1:7890（可选）'
              className='w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all duration-200 shadow-sm hover:border-gray-400 dark:hover:border-gray-500'
            />
          </div>

          {/* 拉取配置按钮 */}
          <div className='pt-2'>
            <button
              onClick={handleFetchConfig}
              disabled={isLoading('fetchConfig') || !subscriptionUrl.trim()}
              className={`w-full px-6 py-3 rounded-lg font-medium transition-all duration-200 ${
                isLoading('fetchConfig') || !subscriptionUrl.trim()
                  ? buttonStyles.disabled
                  : buttonStyles.success
              }`}
            >
              {isLoading('fetchConfig') ? (
                <div className='flex items-center justify-center gap-2'>
                  <div className='w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin'></div>
                  拉取中…
                </div>
              ) : (
                '拉取配置'
              )}
            </button>
          </div>

          {/* 自动更新开关 */}
          <div className='flex items-center justify-between'>
            <div>
              <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                自动更新
              </label>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                启用后系统将定期自动拉取最新配置
              </p>
            </div>
            <button
              type='button'
              onClick={() => setAutoUpdate(!autoUpdate)}
              disabled={false}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                autoUpdate ? buttonStyles.toggleOn : buttonStyles.toggleOff
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full ${
                  buttonStyles.toggleThumb
                } transition-transform ${
                  autoUpdate
                    ? buttonStyles.toggleThumbOn
                    : buttonStyles.toggleThumbOff
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* 配置文件编辑区域 */}
      <div className='space-y-4'>
        <div className='relative'>
          <textarea
            value={configContent}
            onChange={(e) => setConfigContent(e.target.value)}
            rows={20}
            placeholder='请输入配置文件内容（JSON 格式）...'
            disabled={false}
            className='w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 font-mono text-sm leading-relaxed resize-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500'
            style={{
              fontFamily:
                'ui-monospace, SFMono-Regular, "SF Mono", Consolas, "Liberation Mono", Menlo, monospace',
            }}
            spellCheck={false}
            data-gramm={false}
          />
        </div>

        {/* 文件上传区域 */}
        <div className='border-t border-gray-200 dark:border-gray-700 pt-4'>
          <div className='flex items-center justify-between mb-3'>
            <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              上传JSON配置文件
            </label>
            <div className='text-xs text-gray-500 dark:text-gray-400'>
              支持根据API字段自动去重
            </div>
          </div>
          <div className='relative'>
            <input
              type='file'
              accept='.json'
              onChange={handleFileUpload}
              disabled={isLoading('uploadConfig')}
              className='hidden'
              id='json-file-upload'
            />
            <label
              htmlFor='json-file-upload'
              className={`flex items-center justify-center w-full px-4 py-3 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg cursor-pointer transition-colors ${
                isLoading('uploadConfig')
                  ? 'bg-gray-100 dark:bg-gray-800 cursor-not-allowed opacity-50'
                  : 'bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-gray-400 dark:hover:border-gray-500'
              }`}
            >
              <div className='flex items-center space-x-2'>
                {isLoading('uploadConfig') ? (
                  <>
                    <div className='w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin'></div>
                    <span className='text-sm text-gray-600 dark:text-gray-400'>
                      上传中...
                    </span>
                  </>
                ) : (
                  <>
                    <svg
                      className='w-5 h-5 text-gray-400'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12'
                      />
                    </svg>
                    <span className='text-sm text-gray-600 dark:text-gray-400'>
                      点击选择JSON文件或拖拽到此处
                    </span>
                  </>
                )}
              </div>
            </label>
          </div>
          <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
            上传的JSON配置将自动合并到当前配置，重复的API地址将被自动过滤
          </p>
        </div>

        <div className='flex items-center justify-between'>
          <div className='text-xs text-gray-500 dark:text-gray-400'>
            支持 JSON 格式，用于配置视频源和自定义分类
          </div>
          <button
            onClick={handleSave}
            disabled={isLoading('saveConfig')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              isLoading('saveConfig')
                ? buttonStyles.disabled
                : buttonStyles.success
            }`}
          >
            {isLoading('saveConfig') ? '保存中…' : '保存'}
          </button>
        </div>
      </div>

      {/* 通用弹窗组件 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
      />
    </div>
  );
};

// 个性化配置组件
const ThemeConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [themeSettings, setThemeSettings] = useState({
    enableBuiltInTheme: false,
    builtInTheme: 'default',
    customCSS: '',
    enableCache: true,
    cacheMinutes: 1440, // 默认1天（1440分钟）
    progressThumbType: 'default' as 'default' | 'preset' | 'custom',
    progressThumbPresetId: '',
    progressThumbCustomUrl: '',
    loadingStyle: 'talisman' as 'classic' | 'grid' | 'talisman',
    rateBadgeStyle: 'flag' as 'default' | 'flag' | 'medal',
  });
  const [loginBackgroundImages, setLoginBackgroundImages] = useState<string[]>([
    '',
  ]);
  const [registerBackgroundImages, setRegisterBackgroundImages] = useState<
    string[]
  >(['']);
  const [homeBackgroundImages, setHomeBackgroundImages] = useState<string[]>([
    '',
  ]);

  useEffect(() => {
    if (config?.ThemeConfig) {
      setThemeSettings({
        enableBuiltInTheme: config.ThemeConfig.enableBuiltInTheme || false,
        builtInTheme: config.ThemeConfig.builtInTheme || 'default',
        customCSS: config.ThemeConfig.customCSS || '',
        enableCache: config.ThemeConfig.enableCache !== false,
        cacheMinutes: config.ThemeConfig.cacheMinutes || 1440,
        progressThumbType: config.ThemeConfig.progressThumbType || 'default',
        progressThumbPresetId: config.ThemeConfig.progressThumbPresetId || '',
        progressThumbCustomUrl: config.ThemeConfig.progressThumbCustomUrl || '',
        loadingStyle: config.ThemeConfig.loadingStyle || 'talisman',
        rateBadgeStyle: config.ThemeConfig.rateBadgeStyle || 'flag',
      });

      // 解析背景图配置
      if (config.ThemeConfig.loginBackgroundImage) {
        const urls = config.ThemeConfig.loginBackgroundImage
          .split('\n')
          .map((url) => url.trim())
          .filter((url) => url !== '');
        setLoginBackgroundImages(urls.length > 0 ? urls : ['']);
      } else {
        setLoginBackgroundImages(['']);
      }

      if (config.ThemeConfig.registerBackgroundImage) {
        const urls = config.ThemeConfig.registerBackgroundImage
          .split('\n')
          .map((url) => url.trim())
          .filter((url) => url !== '');
        setRegisterBackgroundImages(urls.length > 0 ? urls : ['']);
      } else {
        setRegisterBackgroundImages(['']);
      }

      if (config.ThemeConfig.homeBackgroundImage) {
        const urls = config.ThemeConfig.homeBackgroundImage
          .split('\n')
          .map((url) => url.trim())
          .filter((url) => url !== '');
        setHomeBackgroundImages(urls.length > 0 ? urls : ['']);
      } else {
        setHomeBackgroundImages(['']);
      }
    }
  }, [config]);

  const handleSave = async () => {
    await withLoading('saveThemeConfig', async () => {
      try {
        // 验证登录背景图URL格式
        const validLoginUrls = loginBackgroundImages
          .map((url) => url.trim())
          .filter((url) => url !== '');

        for (const url of validLoginUrls) {
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showAlert({
              type: 'error',
              title: '格式错误',
              message: `登录界面背景图URL格式错误：${url}\n每个URL必须以http://或https://开头`,
              showConfirm: true,
            });
            return;
          }
        }

        // 验证注册背景图URL格式
        const validRegisterUrls = registerBackgroundImages
          .map((url) => url.trim())
          .filter((url) => url !== '');

        for (const url of validRegisterUrls) {
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showAlert({
              type: 'error',
              title: '格式错误',
              message: `注册界面背景图URL格式错误：${url}\n每个URL必须以http://或https://开头`,
              showConfirm: true,
            });
            return;
          }
        }

        const validHomeUrls = homeBackgroundImages
          .map((url) => url.trim())
          .filter((url) => url !== '');

        for (const url of validHomeUrls) {
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showAlert({
              type: 'error',
              title: '格式错误',
              message: `首页背景图URL格式错误：${url}\n每个URL必须以http://或https://开头`,
              showConfirm: true,
            });
            return;
          }
        }

        const response = await fetch('/api/admin/theme', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...themeSettings,
            loginBackgroundImage: validLoginUrls.join('\n'),
            registerBackgroundImage: validRegisterUrls.join('\n'),
            homeBackgroundImage: validHomeUrls.join('\n'),
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || '保存失败');
        }

        showAlert({
          type: 'success',
          title: '保存成功',
          message: '个性化配置已更新',
          timer: 2000,
        });

        await refreshConfig();

        // 刷新页面以应用新主题
        setTimeout(() => {
          window.location.reload();
        }, 1000);
      } catch (error) {
        showAlert({
          type: 'error',
          title: '保存失败',
          message: (error as Error).message,
        });
      }
    });
  };

  const builtInThemes = [
    {
      value: 'default',
      label: '默认主题',
      color: '#3b82f6',
    },
    {
      value: 'dark_blue',
      label: '深蓝夜空',
      color: '#3b82f6',
    },
    {
      value: 'purple_dream',
      label: '紫色梦境',
      color: '#a78bfa',
    },
    {
      value: 'green_forest',
      label: '翠绿森林',
      color: '#10b981',
    },
    {
      value: 'orange_sunset',
      label: '橙色日落',
      color: '#f97316',
    },
    {
      value: 'pink_candy',
      label: '粉色糖果',
      color: '#ec4899',
    },
    {
      value: 'cyan_ocean',
      label: '青色海洋',
      color: '#06b6d4',
    },
  ];

  return (
    <div className='space-y-6'>
      {/* 主题类型选择 */}
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
          主题类型
        </h3>
        <div className='space-y-4'>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={!themeSettings.enableBuiltInTheme}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  enableBuiltInTheme: false,
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>
              自定义CSS（使用下方的CSS编辑器）
            </span>
          </label>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={themeSettings.enableBuiltInTheme}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  enableBuiltInTheme: true,
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>
              内置主题（使用预设的主题样式）
            </span>
          </label>
        </div>
      </div>

      {/* 内置主题选择 */}
      {themeSettings.enableBuiltInTheme && (
        <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
          <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
            选择内置主题
          </h3>
          <div className='flex flex-wrap gap-3'>
            {builtInThemes.map((theme) => (
              <div
                key={theme.value}
                onClick={() =>
                  setThemeSettings((prev) => ({
                    ...prev,
                    builtInTheme: theme.value,
                  }))
                }
                className={`cursor-pointer rounded-lg border-2 p-3 transition-all hover:shadow-md ${
                  themeSettings.builtInTheme === theme.value
                    ? 'border-blue-500 ring-2 ring-blue-200 dark:ring-blue-800 bg-blue-50 dark:bg-blue-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <div className='flex items-center gap-3'>
                  {/* 圆形颜色预览 */}
                  <div
                    className='w-10 h-10 rounded-full flex-shrink-0 shadow-sm'
                    style={{ backgroundColor: theme.color }}
                  />
                  {/* 主题名称 */}
                  <div className='flex items-center gap-2'>
                    <span className='text-sm font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap'>
                      {theme.label}
                    </span>
                    {themeSettings.builtInTheme === theme.value && (
                      <div className='w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center flex-shrink-0'>
                        <svg
                          className='w-2.5 h-2.5 text-white'
                          fill='none'
                          stroke='currentColor'
                          viewBox='0 0 24 24'
                        >
                          <path
                            strokeLinecap='round'
                            strokeLinejoin='round'
                            strokeWidth={3}
                            d='M5 13l4 4L19 7'
                          />
                        </svg>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className='mt-4 text-sm text-gray-600 dark:text-gray-400'>
            注意：启用内置主题时，自定义CSS将被禁用
          </p>
        </div>
      )}

      {/* 自定义CSS编辑器 */}
      {!themeSettings.enableBuiltInTheme && (
        <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
          <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
            自定义CSS
          </h3>
          <textarea
            value={themeSettings.customCSS}
            onChange={(e) =>
              setThemeSettings((prev) => ({
                ...prev,
                customCSS: e.target.value,
              }))
            }
            placeholder='在此输入自定义CSS代码...'
            className='w-full h-96 px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-mono text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent'
          />
          <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
            提示：可以使用CSS变量、媒体查询等高级特性
          </p>
        </div>
      )}

      {/* 缓存设置 */}
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
          缓存设置
        </h3>
        <div className='space-y-4'>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='checkbox'
              checked={themeSettings.enableCache}
              onChange={(e) =>
                setThemeSettings((prev) => ({
                  ...prev,
                  enableCache: e.target.checked,
                }))
              }
              className='w-4 h-4 text-blue-600 rounded'
            />
            <span className='text-gray-900 dark:text-gray-100'>
              启用浏览器缓存（推荐）
            </span>
          </label>

          {themeSettings.enableCache && (
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                缓存时间（分钟）
              </label>
              <input
                type='number'
                min='1'
                max='43200'
                value={themeSettings.cacheMinutes}
                onChange={(e) =>
                  setThemeSettings((prev) => ({
                    ...prev,
                    cacheMinutes: parseInt(e.target.value) || 1440,
                  }))
                }
                className='w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent'
              />
              <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
                建议值：60分钟（1小时）、1440分钟（1天）、10080分钟（7天）
              </p>
            </div>
          )}
        </div>
        <p className='mt-4 text-sm text-gray-600 dark:text-gray-400'>
          启用后，用户浏览器会缓存CSS文件指定时间，减少服务器负载。启用该项可能会导致主题更新延迟。
        </p>
      </div>

      {/* 背景图配置 */}
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
          背景图配置
        </h3>
        <div className='space-y-6'>
          {/* 登录界面背景图 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              登录界面背景图
            </label>
            <div className='space-y-2'>
              {loginBackgroundImages.map((url, index) => (
                <div key={index} className='flex gap-2'>
                  <input
                    type='text'
                    value={url}
                    onChange={(e) => {
                      const newImages = [...loginBackgroundImages];
                      newImages[index] = e.target.value;
                      setLoginBackgroundImages(newImages);
                    }}
                    placeholder='请输入登录界面背景图URL (http:// 或 https://)'
                    className='flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono text-sm'
                  />
                  {loginBackgroundImages.length > 1 && (
                    <button
                      type='button'
                      onClick={() => {
                        setLoginBackgroundImages(
                          loginBackgroundImages.filter((_, i) => i !== index)
                        );
                      }}
                      className='px-3 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors'
                      title='删除'
                    >
                      <svg
                        className='w-5 h-5'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M6 18L18 6M6 6l12 12'
                        />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
              <button
                type='button'
                onClick={() =>
                  setLoginBackgroundImages([...loginBackgroundImages, ''])
                }
                className='flex items-center gap-2 px-4 py-2 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors'
              >
                <svg
                  className='w-5 h-5'
                  fill='none'
                  stroke='currentColor'
                  viewBox='0 0 24 24'
                >
                  <path
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth={2}
                    d='M12 4v16m8-8H4'
                  />
                </svg>
                <span>添加URL</span>
              </button>
            </div>
          </div>

          {/* 注册界面背景图 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              注册界面背景图
            </label>
            <div className='space-y-2'>
              {registerBackgroundImages.map((url, index) => (
                <div key={index} className='flex gap-2'>
                  <input
                    type='text'
                    value={url}
                    onChange={(e) => {
                      const newImages = [...registerBackgroundImages];
                      newImages[index] = e.target.value;
                      setRegisterBackgroundImages(newImages);
                    }}
                    placeholder='请输入注册界面背景图URL (http:// 或 https://)'
                    className='flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono text-sm'
                  />
                  {registerBackgroundImages.length > 1 && (
                    <button
                      type='button'
                      onClick={() => {
                        setRegisterBackgroundImages(
                          registerBackgroundImages.filter((_, i) => i !== index)
                        );
                      }}
                      className='px-3 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors'
                      title='删除'
                    >
                      <svg
                        className='w-5 h-5'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M6 18L18 6M6 6l12 12'
                        />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
              <button
                type='button'
                onClick={() =>
                  setRegisterBackgroundImages([...registerBackgroundImages, ''])
                }
                className='flex items-center gap-2 px-4 py-2 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors'
              >
                <svg
                  className='w-5 h-5'
                  fill='none'
                  stroke='currentColor'
                  viewBox='0 0 24 24'
                >
                  <path
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth={2}
                    d='M12 4v16m8-8H4'
                  />
                </svg>
                <span>添加URL</span>
              </button>
            </div>
          </div>

          {/* 首页背景图 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              首页背景图
            </label>
            <div className='space-y-2'>
              {homeBackgroundImages.map((url, index) => (
                <div key={index} className='flex gap-2'>
                  <input
                    type='text'
                    value={url}
                    onChange={(e) => {
                      const newImages = [...homeBackgroundImages];
                      newImages[index] = e.target.value;
                      setHomeBackgroundImages(newImages);
                    }}
                    placeholder='请输入首页背景图URL (http:// 或 https://)'
                    className='flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono text-sm'
                  />
                  {homeBackgroundImages.length > 1 && (
                    <button
                      type='button'
                      onClick={() => {
                        setHomeBackgroundImages(
                          homeBackgroundImages.filter((_, i) => i !== index)
                        );
                      }}
                      className='px-3 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors'
                      title='删除'
                    >
                      <svg
                        className='w-5 h-5'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M6 18L18 6M6 6l12 12'
                        />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
              <button
                type='button'
                onClick={() =>
                  setHomeBackgroundImages([...homeBackgroundImages, ''])
                }
                className='flex items-center gap-2 px-4 py-2 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors'
              >
                <svg
                  className='w-5 h-5'
                  fill='none'
                  stroke='currentColor'
                  viewBox='0 0 24 24'
                >
                  <path
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth={2}
                    d='M12 4v16m8-8H4'
                  />
                </svg>
                <span>添加URL</span>
              </button>
            </div>
          </div>
        </div>
        <p className='mt-4 text-sm text-gray-600 dark:text-gray-400'>
          配置登录、注册和首页的背景图链接，留空则使用默认样式。支持配置多张图片，将随机展示其中一张
        </p>
      </div>

      {/* 进度条图标配置 */}
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2'>
          <Palette className='w-5 h-5' />
          进度条图标
        </h3>
        <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
          自定义视频播放器进度条的滑块图标，让播放器更具个性
        </p>

        {/* 图标类型选择 */}
        <div className='space-y-4 mb-6'>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={themeSettings.progressThumbType === 'default'}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbType: 'default',
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>默认圆点</span>
          </label>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={themeSettings.progressThumbType === 'preset'}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbType: 'preset',
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>内置图标</span>
          </label>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={themeSettings.progressThumbType === 'custom'}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbType: 'custom',
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>自定义图标</span>
          </label>
        </div>

        {/* 预制图标选择 */}
        {themeSettings.progressThumbType === 'preset' && (
          <div className='space-y-3 mb-4'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
              选择内置图标
            </label>
            <div className='grid grid-cols-2 md:grid-cols-3 gap-3'>
              {[
                {
                  id: 'renako',
                  name: '玲奈子',
                  url: '/icons/q/renako.png',
                  color: '#ec4899',
                },
                {
                  id: 'irena',
                  name: '伊蕾娜',
                  url: '/icons/q/irena.png',
                  color: '#f8fafc',
                },
                {
                  id: 'emilia',
                  name: '爱蜜莉雅',
                  url: '/icons/q/emilia.png',
                  color: '#f8fafc',
                },
              ].map((thumb) => (
                <button
                  key={thumb.id}
                  type='button'
                  onClick={() =>
                    setThemeSettings((prev) => ({
                      ...prev,
                      progressThumbPresetId: thumb.id,
                    }))
                  }
                  className={`relative p-4 border-2 rounded-lg transition-all ${
                    themeSettings.progressThumbPresetId === thumb.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                      : 'border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
                  }`}
                >
                  <div className='flex flex-col items-center gap-2'>
                    <img
                      src={thumb.url}
                      alt={thumb.name}
                      className='w-12 h-12 object-contain'
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="48" height="48"%3E%3Crect width="48" height="48" fill="%23ddd"/%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em" fill="%23999"%3E?%3C/text%3E%3C/svg%3E';
                      }}
                    />
                    <span className='text-sm font-medium text-gray-700 dark:text-gray-300 text-center'>
                      {thumb.name}
                    </span>
                    <div
                      className='w-8 h-2 rounded-full'
                      style={{ backgroundColor: thumb.color }}
                      title='进度条颜色'
                    />
                  </div>
                  {themeSettings.progressThumbPresetId === thumb.id && (
                    <div className='absolute top-2 right-2'>
                      <Check className='w-5 h-5 text-blue-600 dark:text-blue-400' />
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 自定义图标URL输入 */}
        {themeSettings.progressThumbType === 'custom' && (
          <div className='space-y-3'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
              自定义图标URL
            </label>
            <input
              type='text'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400'
              placeholder='例如: https://example.com/icon.png'
              value={themeSettings.progressThumbCustomUrl}
              onChange={(e) =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbCustomUrl: e.target.value,
                }))
              }
            />
            <p className='text-xs text-gray-500 dark:text-gray-400'>
              支持 PNG、JPG、GIF、WebP 格式，建议尺寸
              32x32px，图片URL必须可公开访问
            </p>
            {themeSettings.progressThumbCustomUrl && (
              <div className='mt-2 p-3 bg-gray-50 dark:bg-gray-700 rounded-lg'>
                <p className='text-xs text-gray-600 dark:text-gray-400 mb-2'>
                  预览：
                </p>
                <img
                  src={themeSettings.progressThumbCustomUrl}
                  alt='自定义图标预览'
                  className='w-12 h-12 object-contain border border-gray-300 dark:border-gray-600 rounded'
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                    const parent = (e.target as HTMLImageElement).parentElement;
                    if (parent && !parent.querySelector('.error-msg')) {
                      const errorMsg = document.createElement('p');
                      errorMsg.className = 'text-xs text-red-500 error-msg';
                      errorMsg.textContent = '图片加载失败，请检查URL是否正确';
                      parent.appendChild(errorMsg);
                    }
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 初始化加载样式配置 */}
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2'>
          <Video className='w-5 h-5' />
          初始化加载样式
        </h3>
        <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
          播放页、直播页首屏加载动画的款式。颜色跟随站点主题色，保存后刷新页面生效
        </p>

        <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
          {(
            [
              {
                id: 'talisman',
                name: '魔法阵',
                desc: '默认',
                preview: (
                  <svg
                    viewBox='0 0 100 100'
                    className='w-12 h-12 text-green-500'
                    fill='none'
                    stroke='currentColor'
                  >
                    <circle cx='50' cy='50' r='46' strokeWidth='2' />
                    <circle
                      cx='50'
                      cy='50'
                      r='34'
                      strokeWidth='1.5'
                      strokeDasharray='4 4'
                    />
                    <polygon points='50,10 85,70 15,70' strokeWidth='2' />
                    <polygon points='50,90 15,30 85,30' strokeWidth='2' />
                    <circle cx='50' cy='50' r='6' fill='currentColor' />
                  </svg>
                ),
              },
              {
                id: 'grid',
                name: '方格',
                desc: '',
                preview: (
                  <div className='grid grid-cols-2 gap-1 w-12 h-12'>
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div
                        key={i}
                        className={`rounded-sm ${
                          i < 2
                            ? 'bg-green-500'
                            : 'bg-gray-300 dark:bg-gray-600'
                        }`}
                      />
                    ))}
                  </div>
                ),
              },
              {
                id: 'classic',
                name: '旧版',
                desc: '',
                preview: <span className='text-4xl leading-none'>📺</span>,
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type='button'
              onClick={() =>
                setThemeSettings((prev) => ({ ...prev, loadingStyle: opt.id }))
              }
              className={`relative p-4 border-2 rounded-lg transition-all ${
                themeSettings.loadingStyle === opt.id
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
              }`}
            >
              <div className='flex flex-col items-center gap-2'>
                <div className='w-12 h-12 flex items-center justify-center'>
                  {opt.preview}
                </div>
                <span className='text-sm font-medium text-gray-700 dark:text-gray-300 text-center'>
                  {opt.name}
                  {opt.desc ? `（${opt.desc}）` : ''}
                </span>
              </div>
              {themeSettings.loadingStyle === opt.id && (
                <div className='absolute top-2 right-2'>
                  <Check className='w-5 h-5 text-blue-600 dark:text-blue-400' />
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 评分星标样式配置 */}
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2'>
          <Video className='w-5 h-5' />
          评分星标样式
        </h3>
        <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
          视频卡片右上角评分徽章的款式
        </p>

        <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
          {(
            [
              {
                id: 'default',
                name: '圆点',
                desc: '',
                preview: (
                  <div className='w-9 h-9 rounded-full bg-pink-500 text-white text-xs font-bold flex items-center justify-center shadow-md'>
                    8.5
                  </div>
                ),
              },
              {
                id: 'flag',
                name: '锦旗',
                desc: '默认',
                preview: (
                  <div
                    className='w-8 flex flex-col items-center pt-1 pb-2 text-[#4a2600] font-extrabold text-sm'
                    style={{
                      background:
                        'linear-gradient(180deg,#ffd54a,#ff8a3d)',
                      clipPath:
                        'polygon(0 0,100% 0,100% 100%,50% 84%,0 100%)',
                    }}
                  >
                    <span className='flex gap-[1px] mb-[1px]'>
                      {Array.from({ length: 3 }).map((_, i) => (
                        <svg
                          key={i}
                          viewBox='0 0 24 24'
                          className='w-2 h-2'
                          fill='#4a2600'
                        >
                          <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                        </svg>
                      ))}
                    </span>
                    8.5
                  </div>
                ),
              },
              {
                id: 'medal',
                name: '勋章',
                desc: '',
                preview: (
                  <div className='flex flex-col items-center'>
                    <div className='relative w-6 h-4 -mb-2'>
                      <i
                        className='absolute left-0 top-0 w-2.5 h-4 -rotate-6 bg-[#ff8a3d] block'
                        style={{
                          clipPath:
                            'polygon(0 0,100% 0,100% 100%,50% 72%,0 100%)',
                        }}
                      />
                      <i
                        className='absolute right-0 top-0 w-2.5 h-4 rotate-6 bg-[#ff8a3d] block'
                        style={{
                          clipPath:
                            'polygon(0 0,100% 0,100% 100%,50% 72%,0 100%)',
                        }}
                      />
                    </div>
                    <div
                      className='relative z-10 w-8 h-8 rounded-full flex flex-col items-center justify-center text-[#4a2600] font-extrabold text-[11px] leading-none border-2 border-white/70'
                      style={{
                        background:
                          'linear-gradient(135deg,#ffd54a,#ff8a3d)',
                      }}
                    >
                      <span className='flex flex-col items-center -mb-[1px]'>
                        <span className='flex'>
                          <svg
                            viewBox='0 0 24 24'
                            className='w-1.5 h-1.5'
                            fill='#4a2600'
                          >
                            <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                          </svg>
                        </span>
                        <span className='flex gap-[1px]'>
                          {Array.from({ length: 2 }).map((_, i) => (
                            <svg
                              key={i}
                              viewBox='0 0 24 24'
                              className='w-1.5 h-1.5'
                              fill='#4a2600'
                            >
                              <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                            </svg>
                          ))}
                        </span>
                      </span>
                      8.5
                    </div>
                  </div>
                ),
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type='button'
              onClick={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  rateBadgeStyle: opt.id,
                }))
              }
              className={`relative p-4 border-2 rounded-lg transition-all ${
                themeSettings.rateBadgeStyle === opt.id
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
              }`}
            >
              <div className='flex flex-col items-center gap-2'>
                <div className='w-12 h-12 flex items-center justify-center'>
                  {opt.preview}
                </div>
                <span className='text-sm font-medium text-gray-700 dark:text-gray-300 text-center'>
                  {opt.name}
                  {opt.desc ? `（${opt.desc}）` : ''}
                </span>
              </div>
              {themeSettings.rateBadgeStyle === opt.id && (
                <div className='absolute top-2 right-2'>
                  <Check className='w-5 h-5 text-blue-600 dark:text-blue-400' />
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 保存按钮 */}
      <div className='flex justify-end'>
        <button
          onClick={handleSave}
          disabled={isLoading('saveThemeConfig')}
          className={
            isLoading('saveThemeConfig')
              ? buttonStyles.disabled
              : buttonStyles.success
          }
        >
          {isLoading('saveThemeConfig') ? '保存中...' : '保存个性化配置'}
        </button>
      </div>

      {/* 弹窗 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
      />
    </div>
  );
};

// 音乐配置组件（已停用）
// const MusicConfigComponent = (...) => { ... }

// 新增站点配置组件
const SiteConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [showEnableCommentsModal, setShowEnableCommentsModal] = useState(false);
  const {
    preview: bangumiProxyScriptPreview,
    handleToggle: handleBangumiProxyScriptToggle,
    copyScript: copyBangumiProxyScript,
    copyLabel: bangumiProxyScriptCopyLabel,
  } = useBangumiProxyScript();
  const [siteSettings, setSiteSettings] = useState<SiteConfig>({
    SiteName: '',
    Announcement: '',
    AnnouncementDisplayMode: 'once',
    SearchDownstreamMaxPage: 1,
    SiteInterfaceCacheTime: 7200,
    DoubanProxyType: 'cmliussss-cdn-tencent',
    DoubanProxy: '',
    DoubanImageProxyType: 'cmliussss-cdn-tencent',
    DoubanImageProxy: '',
    DisableYellowFilter: false,
    FluidSearch: true,
    DanmakuSourceType: 'builtin',
    DanmakuApiBase: 'https://mtvpls-danmu.netlify.app/87654321',
    DanmakuApiToken: '87654321',
    DanmakuAutoLoadDefault: true,
    TMDBApiKey: '',
    TMDBProxy: '',
    TMDBReverseProxy: '',
    TMDBImageBaseUrl: 'https://image.tmdb.org',
    BangumiDataSource: 'direct',
    BangumiCustomBaseUrl: '',
    BangumiCustomImageBaseUrl: '',
    BangumiApiBaseUrl: 'https://api.bgm.tv',
    BangumiImageBaseUrl: '',
    BangumiProxy: '',
    AnimeScheduleDataSource: resolveAnimeScheduleDataSourceSetting(),
    LiveChartProxy: '',
    BannerDataSource: 'Douban',
    RecommendationDataSource: 'Mixed',
    LocalSettingsSyncMode: 'off',
    PansouApiUrl: '',
    PansouUsername: '',
    PansouPassword: '',
    PansouKeywordBlocklist: '',
    MagnetProxy: '',
    MagnetMikanReverseProxy: '',
    MagnetDmhyReverseProxy: '',
    MagnetAcgripReverseProxy: '',
    MagnetNyaaReverseProxy: '',
    EnableComments: false,
    EnableRegistration: false,
    RegistrationRequireTurnstile: false,
    LoginRequireTurnstile: false,
    TurnstileSiteKey: '',
    TurnstileSecretKey: '',
    DefaultUserTags: [],
    EnableOIDCLogin: false,
    EnableOIDCRegistration: false,
    OIDCIssuer: '',
    OIDCAuthorizationEndpoint: '',
    OIDCTokenEndpoint: '',
    OIDCUserInfoEndpoint: '',
    OIDCClientId: '',
    OIDCClientSecret: '',
    OIDCButtonText: '',
    AnalyticsEnabled: false,
    AnalyticsProvider: 'umami',
    AnalyticsScriptUrl: '',
    AnalyticsWebsiteId: '',
    AnalyticsCustomScript: '',
  });

  // 豆瓣数据源相关状态
  const [isDoubanDropdownOpen, setIsDoubanDropdownOpen] = useState(false);
  const [isDoubanImageProxyDropdownOpen, setIsDoubanImageProxyDropdownOpen] =
    useState(false);

  // 豆瓣数据源选项
  const doubanDataSourceOptions = [
    { value: 'direct', label: '直连（服务器直接请求豆瓣）' },
    { value: 'cors-proxy-zwei', label: 'Cors Proxy By Zwei' },
    {
      value: 'cmliussss-cdn-tencent',
      label: '豆瓣 CDN By CMLiussss（腾讯云）',
    },
    { value: 'cmliussss-cdn-ali', label: '豆瓣 CDN By CMLiussss（阿里云）' },
    { value: 'custom', label: '自定义代理' },
  ];

  // 豆瓣图片代理选项
  const doubanImageProxyTypeOptions = [
    { value: 'server', label: '服务器代理（由服务器代理请求豆瓣）' },
    {
      value: 'cmliussss-cdn-tencent',
      label: '豆瓣 CDN By CMLiussss（腾讯云）',
    },
    { value: 'cmliussss-cdn-ali', label: '豆瓣 CDN By CMLiussss（阿里云）' },
    { value: 'custom', label: '自定义代理' },
    {
      value: 'direct',
      label: '直连（浏览器直接请求豆瓣，可能需要浏览器插件才能正常显示）',
    },
    {
      value: 'img3',
      label: '豆瓣官方精品 CDN（阿里云，可能需要浏览器插件才能正常显示）',
    },
  ];

  // 获取感谢信息
  const getThanksInfo = (dataSource: string) => {
    switch (dataSource) {
      case 'cors-proxy-zwei':
        return {
          text: 'Thanks to @Zwei',
          url: 'https://github.com/bestzwei',
        };
      case 'cmliussss-cdn-tencent':
      case 'cmliussss-cdn-ali':
        return {
          text: 'Thanks to @CMLiussss',
          url: 'https://github.com/cmliu',
        };
      default:
        return null;
    }
  };

  useEffect(() => {
    if (config?.SiteConfig) {
      setSiteSettings({
        ...config.SiteConfig,
        DoubanProxyType:
          config.SiteConfig.DoubanProxyType || 'cmliussss-cdn-tencent',
        DoubanProxy: config.SiteConfig.DoubanProxy || '',
        DoubanImageProxyType:
          config.SiteConfig.DoubanImageProxyType || 'cmliussss-cdn-tencent',
        DoubanImageProxy: config.SiteConfig.DoubanImageProxy || '',
        DisableYellowFilter: config.SiteConfig.DisableYellowFilter || false,
        FluidSearch: config.SiteConfig.FluidSearch || true,
        DanmakuSourceType: config.SiteConfig.DanmakuSourceType || 'custom',
        DanmakuApiBase:
          config.SiteConfig.DanmakuApiBase || 'http://localhost:9321',
        DanmakuApiToken: config.SiteConfig.DanmakuApiToken || '87654321',
        DanmakuAutoLoadDefault:
          config.SiteConfig.DanmakuAutoLoadDefault !== false,
        TMDBApiKey: config.SiteConfig.TMDBApiKey || '',
        TMDBProxy: config.SiteConfig.TMDBProxy || '',
        TMDBReverseProxy: config.SiteConfig.TMDBReverseProxy || '',
        TMDBImageBaseUrl:
          config.SiteConfig.TMDBImageBaseUrl || 'https://image.tmdb.org',
        BangumiDataSource: config.SiteConfig.BangumiDataSource || 'direct',
        BangumiCustomBaseUrl: config.SiteConfig.BangumiCustomBaseUrl || '',
        BangumiCustomImageBaseUrl:
          config.SiteConfig.BangumiCustomImageBaseUrl || '',
        BangumiApiBaseUrl:
          config.SiteConfig.BangumiApiBaseUrl || 'https://api.bgm.tv',
        BangumiImageBaseUrl: config.SiteConfig.BangumiImageBaseUrl || '',
        BangumiProxy: config.SiteConfig.BangumiProxy || '',
        AnimeScheduleDataSource: resolveAnimeScheduleDataSourceSetting(
          config.SiteConfig.AnimeScheduleDataSource
        ),
        LiveChartProxy: config.SiteConfig.LiveChartProxy || '',
        BannerDataSource: config.SiteConfig.BannerDataSource || 'Douban',
        RecommendationDataSource:
          config.SiteConfig.RecommendationDataSource || 'Mixed',
        LocalSettingsSyncMode: config.SiteConfig.LocalSettingsSyncMode || 'off',
        PansouApiUrl: config.SiteConfig.PansouApiUrl || '',
        PansouUsername: config.SiteConfig.PansouUsername || '',
        PansouPassword: config.SiteConfig.PansouPassword || '',
        PansouKeywordBlocklist: config.SiteConfig.PansouKeywordBlocklist || '',
        MagnetProxy: config.SiteConfig.MagnetProxy || '',
        MagnetMikanReverseProxy:
          config.SiteConfig.MagnetMikanReverseProxy || '',
        MagnetDmhyReverseProxy: config.SiteConfig.MagnetDmhyReverseProxy || '',
        MagnetAcgripReverseProxy:
          config.SiteConfig.MagnetAcgripReverseProxy || '',
        MagnetNyaaReverseProxy: config.SiteConfig.MagnetNyaaReverseProxy || '',
        EnableComments: config.SiteConfig.EnableComments || false,
        AnnouncementDisplayMode:
          config.SiteConfig.AnnouncementDisplayMode === 'every'
            ? 'every'
            : 'once',
      });
    }
  }, [config]);

  // 点击外部区域关闭下拉框
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (isDoubanDropdownOpen) {
        const target = event.target as Element;
        if (!target.closest('[data-dropdown="douban-datasource"]')) {
          setIsDoubanDropdownOpen(false);
        }
      }
    };

    if (isDoubanDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () =>
        document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isDoubanDropdownOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (isDoubanImageProxyDropdownOpen) {
        const target = event.target as Element;
        if (!target.closest('[data-dropdown="douban-image-proxy"]')) {
          setIsDoubanImageProxyDropdownOpen(false);
        }
      }
    };

    if (isDoubanImageProxyDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () =>
        document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isDoubanImageProxyDropdownOpen]);

  // 处理豆瓣数据源变化
  const handleDoubanDataSourceChange = (value: string) => {
    setSiteSettings((prev) => ({
      ...prev,
      DoubanProxyType: value,
    }));
  };

  // 处理豆瓣图片代理变化
  const handleDoubanImageProxyChange = (value: string) => {
    setSiteSettings((prev) => ({
      ...prev,
      DoubanImageProxyType: value,
    }));
  };

  // 处理评论开关变化
  const handleCommentsToggle = (checked: boolean) => {
    if (checked) {
      // 如果要开启评论，弹出确认框
      setShowEnableCommentsModal(true);
    } else {
      // 直接关闭评论
      setSiteSettings((prev) => ({
        ...prev,
        EnableComments: false,
      }));
    }
  };

  // 确认开启评论
  const handleConfirmEnableComments = () => {
    setSiteSettings((prev) => ({
      ...prev,
      EnableComments: true,
    }));
    setShowEnableCommentsModal(false);
  };

  const handleCopyBangumiProxyScript = async () => {
    try {
      if (await copyBangumiProxyScript()) {
        showSuccess('已复制 Bangumi Workers 脚本', showAlert);
      }
    } catch (error) {
      console.error('复制 Bangumi Workers 脚本失败:', error);
      showError('复制失败', showAlert);
    }
  };

  // 保存站点配置
  const handleSave = async () => {
    await withLoading('saveSiteConfig', async () => {
      try {
        const resp = await fetch('/api/admin/site', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...siteSettings }),
        });

        if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          throw new Error(data.error || `保存失败: ${resp.status}`);
        }

        showSuccess('保存成功, 请刷新页面', showAlert);
        await refreshConfig();
      } catch (err) {
        showError(err instanceof Error ? err.message : '保存失败', showAlert);
        throw err;
      }
    });
  };

  if (!config) {
    return (
      <div className='text-center text-gray-500 dark:text-gray-400'>
        加载中...
      </div>
    );
  }

  return (
    <div className='space-y-6'>
      {/* 站点名称 */}
      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
          站点名称
        </label>
        <input
          type='text'
          value={siteSettings.SiteName}
          onChange={(e) =>
            setSiteSettings((prev) => ({ ...prev, SiteName: e.target.value }))
          }
          className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
        />
      </div>

      {/* 站点公告 */}
      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
          站点公告
        </label>
        <textarea
          value={siteSettings.Announcement}
          onChange={(e) =>
            setSiteSettings((prev) => ({
              ...prev,
              Announcement: e.target.value,
            }))
          }
          rows={3}
          className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
        />
      </div>

      {/* 公告显示模式 */}
      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
          公告显示模式
        </label>
        <div className='flex gap-4'>
          <label className='inline-flex items-center gap-2 cursor-pointer'>
            <input
              type='radio'
              name='announcementDisplayMode'
              value='once'
              checked={siteSettings.AnnouncementDisplayMode !== 'every'}
              onChange={() =>
                setSiteSettings((prev) => ({
                  ...prev,
                  AnnouncementDisplayMode: 'once',
                }))
              }
              className='text-green-600 focus:ring-green-500'
            />
            <span className='text-sm text-gray-700 dark:text-gray-300'>
              单次显示
            </span>
          </label>
          <label className='inline-flex items-center gap-2 cursor-pointer'>
            <input
              type='radio'
              name='announcementDisplayMode'
              value='every'
              checked={siteSettings.AnnouncementDisplayMode === 'every'}
              onChange={() =>
                setSiteSettings((prev) => ({
                  ...prev,
                  AnnouncementDisplayMode: 'every',
                }))
              }
              className='text-green-600 focus:ring-green-500'
            />
            <span className='text-sm text-gray-700 dark:text-gray-300'>
              每次显示
            </span>
          </label>
        </div>
      </div>

      {/* 豆瓣数据源设置 */}
      <div className='space-y-3'>
        <div>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            豆瓣数据代理
          </label>
          <div className='relative' data-dropdown='douban-datasource'>
            {/* 自定义下拉选择框 */}
            <button
              type='button'
              onClick={() => setIsDoubanDropdownOpen(!isDoubanDropdownOpen)}
              className='w-full px-3 py-2.5 pr-10 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-all duration-200 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-sm hover:border-gray-400 dark:hover:border-gray-500 text-left'
            >
              {
                doubanDataSourceOptions.find(
                  (option) => option.value === siteSettings.DoubanProxyType
                )?.label
              }
            </button>

            {/* 下拉箭头 */}
            <div className='absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none'>
              <ChevronDown
                className={`w-4 h-4 text-gray-400 dark:text-gray-500 transition-transform duration-200 ${
                  isDoubanDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </div>

            {/* 下拉选项列表 */}
            {isDoubanDropdownOpen && (
              <div className='absolute z-50 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto'>
                {doubanDataSourceOptions.map((option) => (
                  <button
                    key={option.value}
                    type='button'
                    onClick={() => {
                      handleDoubanDataSourceChange(option.value);
                      setIsDoubanDropdownOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 text-left text-sm transition-colors duration-150 flex items-center justify-between hover:bg-gray-100 dark:hover:bg-gray-700 ${
                      siteSettings.DoubanProxyType === option.value
                        ? 'bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400'
                        : 'text-gray-900 dark:text-gray-100'
                    }`}
                  >
                    <span className='truncate'>{option.label}</span>
                    {siteSettings.DoubanProxyType === option.value && (
                      <Check className='w-4 h-4 text-green-600 dark:text-green-400 flex-shrink-0 ml-2' />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            选择获取豆瓣数据的方式
          </p>

          {/* 感谢信息 */}
          {getThanksInfo(siteSettings.DoubanProxyType) && (
            <div className='mt-3'>
              <button
                type='button'
                onClick={() =>
                  window.open(
                    getThanksInfo(siteSettings.DoubanProxyType)!.url,
                    '_blank'
                  )
                }
                className='flex items-center justify-center gap-1.5 w-full px-3 text-xs text-gray-500 dark:text-gray-400 cursor-pointer'
              >
                <span className='font-medium'>
                  {getThanksInfo(siteSettings.DoubanProxyType)!.text}
                </span>
                <ExternalLink className='w-3.5 opacity-70' />
              </button>
            </div>
          )}
        </div>

        {/* 豆瓣代理地址设置 - 仅在选择自定义代理时显示 */}
        {siteSettings.DoubanProxyType === 'custom' && (
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              豆瓣代理地址
            </label>
            <input
              type='text'
              placeholder='例如: https://proxy.example.com/fetch?url='
              value={siteSettings.DoubanProxy}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  DoubanProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-all duration-200 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 shadow-sm hover:border-gray-400 dark:hover:border-gray-500'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              自定义代理服务器地址
            </p>
          </div>
        )}
      </div>

      {/* 豆瓣图片代理设置 */}
      <div className='space-y-3'>
        <div>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            豆瓣图片代理
          </label>
          <div className='relative' data-dropdown='douban-image-proxy'>
            {/* 自定义下拉选择框 */}
            <button
              type='button'
              onClick={() =>
                setIsDoubanImageProxyDropdownOpen(
                  !isDoubanImageProxyDropdownOpen
                )
              }
              className='w-full px-3 py-2.5 pr-10 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-all duration-200 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-sm hover:border-gray-400 dark:hover:border-gray-500 text-left'
            >
              {
                doubanImageProxyTypeOptions.find(
                  (option) => option.value === siteSettings.DoubanImageProxyType
                )?.label
              }
            </button>

            {/* 下拉箭头 */}
            <div className='absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none'>
              <ChevronDown
                className={`w-4 h-4 text-gray-400 dark:text-gray-500 transition-transform duration-200 ${
                  isDoubanImageProxyDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </div>

            {/* 下拉选项列表 */}
            {isDoubanImageProxyDropdownOpen && (
              <div className='absolute z-50 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto'>
                {doubanImageProxyTypeOptions.map((option) => (
                  <button
                    key={option.value}
                    type='button'
                    onClick={() => {
                      handleDoubanImageProxyChange(option.value);
                      setIsDoubanImageProxyDropdownOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 text-left text-sm transition-colors duration-150 flex items-center justify-between hover:bg-gray-100 dark:hover:bg-gray-700 ${
                      siteSettings.DoubanImageProxyType === option.value
                        ? 'bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400'
                        : 'text-gray-900 dark:text-gray-100'
                    }`}
                  >
                    <span className='truncate'>{option.label}</span>
                    {siteSettings.DoubanImageProxyType === option.value && (
                      <Check className='w-4 h-4 text-green-600 dark:text-green-400 flex-shrink-0 ml-2' />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            选择获取豆瓣图片的方式
          </p>

          {/* 感谢信息 */}
          {getThanksInfo(siteSettings.DoubanImageProxyType) && (
            <div className='mt-3'>
              <button
                type='button'
                onClick={() =>
                  window.open(
                    getThanksInfo(siteSettings.DoubanImageProxyType)!.url,
                    '_blank'
                  )
                }
                className='flex items-center justify-center gap-1.5 w-full px-3 text-xs text-gray-500 dark:text-gray-400 cursor-pointer'
              >
                <span className='font-medium'>
                  {getThanksInfo(siteSettings.DoubanImageProxyType)!.text}
                </span>
                <ExternalLink className='w-3.5 opacity-70' />
              </button>
            </div>
          )}
        </div>

        {/* 豆瓣代理地址设置 - 仅在选择自定义代理时显示 */}
        {siteSettings.DoubanImageProxyType === 'custom' && (
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              豆瓣图片代理地址
            </label>
            <input
              type='text'
              placeholder='例如: https://proxy.example.com/fetch?url='
              value={siteSettings.DoubanImageProxy}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  DoubanImageProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-all duration-200 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 shadow-sm hover:border-gray-400 dark:hover:border-gray-500'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              自定义图片代理服务器地址
            </p>
          </div>
        )}
      </div>

      {/* 搜索接口可拉取最大页数 */}
      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
          搜索接口可拉取最大页数
        </label>
        <input
          type='number'
          min={1}
          value={siteSettings.SearchDownstreamMaxPage}
          onChange={(e) =>
            setSiteSettings((prev) => ({
              ...prev,
              SearchDownstreamMaxPage: Number(e.target.value),
            }))
          }
          className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
        />
      </div>

      {/* 站点接口缓存时间 */}
      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
          站点接口缓存时间（秒）
        </label>
        <input
          type='number'
          min={1}
          value={siteSettings.SiteInterfaceCacheTime}
          onChange={(e) =>
            setSiteSettings((prev) => ({
              ...prev,
              SiteInterfaceCacheTime: Number(e.target.value),
            }))
          }
          className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
        />
      </div>

      {/* 禁用黄色过滤器 */}
      <div>
        <div className='flex items-center justify-between'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            禁用黄色过滤器
          </label>
          <button
            type='button'
            onClick={() =>
              setSiteSettings((prev) => ({
                ...prev,
                DisableYellowFilter: !prev.DisableYellowFilter,
              }))
            }
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
              siteSettings.DisableYellowFilter
                ? buttonStyles.toggleOn
                : buttonStyles.toggleOff
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full ${
                buttonStyles.toggleThumb
              } transition-transform ${
                siteSettings.DisableYellowFilter
                  ? buttonStyles.toggleThumbOn
                  : buttonStyles.toggleThumbOff
              }`}
            />
          </button>
        </div>
        <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
          禁用黄色内容的过滤功能，允许显示所有内容。
        </p>
      </div>

      {/* 流式搜索 */}
      <div>
        <div className='flex items-center justify-between'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            启用流式搜索
          </label>
          <button
            type='button'
            onClick={() =>
              setSiteSettings((prev) => ({
                ...prev,
                FluidSearch: !prev.FluidSearch,
              }))
            }
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
              siteSettings.FluidSearch
                ? buttonStyles.toggleOn
                : buttonStyles.toggleOff
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full ${
                buttonStyles.toggleThumb
              } transition-transform ${
                siteSettings.FluidSearch
                  ? buttonStyles.toggleThumbOn
                  : buttonStyles.toggleThumbOff
              }`}
            />
          </button>
        </div>
        <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
          启用后搜索结果将实时流式返回,提升用户体验。
        </p>
      </div>

      {/* 本地设置云同步模式 */}
      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
          本地设置云同步
        </label>
        <select
          value={siteSettings.LocalSettingsSyncMode || 'off'}
          onChange={(e) =>
            setSiteSettings((prev) => ({
              ...prev,
              LocalSettingsSyncMode: e.target.value as
                | 'off'
                | 'manual'
                | 'auto',
            }))
          }
          className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
        >
          <option value='off'>关闭</option>
          <option value='manual'>手动模式</option>
          <option value='auto'>自动模式</option>
        </select>
        <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
          登录用户可把本地设置同步到云端，多设备保持一致。
          <br />
          手动模式：本地设置面板右上角出现「备份/恢复」按钮。
          <br />
          自动模式：进入网站自动拉取云端副本，打开本地设置面板时后台静默同步。
        </p>
      </div>

      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          数据源配置
        </summary>
        <div className='mt-4 space-y-4'>
          {/* 轮播图数据源 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              轮播图数据源
            </label>
            <select
              value={siteSettings.BannerDataSource || 'Douban'}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  BannerDataSource: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            >
              <option value='Douban'>豆瓣</option>
              <option value='TMDB'>TMDB</option>
              <option value='TX'>TX</option>
            </select>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              选择首页轮播图的数据来源
            </p>
          </div>

          {/* 更多推荐数据源 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              更多推荐数据源
            </label>
            <select
              value={siteSettings.RecommendationDataSource || 'Mixed'}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  RecommendationDataSource: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            >
              <option value='Mixed'>混合</option>
              <option value='Douban'>豆瓣</option>
              <option value='TMDB'>TMDB</option>
            </select>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              选择详情页"更多推荐"的数据来源。混合模式会根据豆瓣ID和评论开关自动切换数据源
            </p>
          </div>
        </div>
      </details>

      {/* 弹幕 API 配置 */}
      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          弹幕配置
        </summary>
        <div className='mt-4 space-y-4'>
          <div className='inline-flex rounded-lg bg-gray-100 p-1 dark:bg-gray-800'>
            <button
              type='button'
              onClick={() =>
                setSiteSettings((prev) => ({
                  ...prev,
                  DanmakuSourceType: 'builtin',
                }))
              }
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                siteSettings.DanmakuSourceType !== 'custom'
                  ? 'bg-white text-green-600 shadow-sm dark:bg-gray-700 dark:text-green-400'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
              }`}
            >
              内置源
            </button>
            <button
              type='button'
              onClick={() =>
                setSiteSettings((prev) => ({
                  ...prev,
                  DanmakuSourceType: 'custom',
                }))
              }
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                siteSettings.DanmakuSourceType === 'custom'
                  ? 'bg-white text-green-600 shadow-sm dark:bg-gray-700 dark:text-green-400'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
              }`}
            >
              自定义源
            </button>
          </div>

          {siteSettings.DanmakuSourceType !== 'custom' && (
            <p className='text-xs text-amber-600 dark:text-amber-400'>
              ⚠️
              内置弹幕源为多人共享服务，稳定性可能受使用高峰影响，建议自行部署后使用自定义源。
            </p>
          )}

          {siteSettings.DanmakuSourceType === 'custom' && (
            <>
              {/* 弹幕 API 地址 */}
              <div>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  弹幕 API 地址
                </label>
                <input
                  type='text'
                  placeholder='http://localhost:9321'
                  value={siteSettings.DanmakuApiBase}
                  onChange={(e) =>
                    setSiteSettings((prev) => ({
                      ...prev,
                      DanmakuApiBase: e.target.value,
                    }))
                  }
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
                />
                <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                  自定义弹幕服务器的 API 地址。API部署参考
                  <a
                    href='https://github.com/huangxd-/danmu_api.git'
                    target='_blank'
                    rel='noopener noreferrer'
                    className='ml-1 text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300'
                  >
                    danmu_api
                  </a>
                </p>
              </div>

              {/* 弹幕 API Token */}
              <div>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  弹幕 API Token
                </label>
                <input
                  type='text'
                  placeholder='87654321'
                  value={siteSettings.DanmakuApiToken}
                  onChange={(e) =>
                    setSiteSettings((prev) => ({
                      ...prev,
                      DanmakuApiToken: e.target.value,
                    }))
                  }
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
                />
                <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                  自定义弹幕服务器的访问令牌，默认为 87654321
                </p>
              </div>
            </>
          )}

          <div className='flex items-center justify-between'>
            <div>
              <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                默认自动加载弹幕
              </h4>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                新用户或未设置本地偏好时，播放页是否默认自动匹配并加载弹幕。用户仍可在个人设置中自行覆盖。
              </p>
            </div>
            <label className='flex items-center cursor-pointer'>
              <div className='relative'>
                <input
                  type='checkbox'
                  className='sr-only peer'
                  checked={siteSettings.DanmakuAutoLoadDefault !== false}
                  onChange={(e) =>
                    setSiteSettings((prev) => ({
                      ...prev,
                      DanmakuAutoLoadDefault: e.target.checked,
                    }))
                  }
                />
                <div className='w-11 h-6 bg-gray-300 rounded-full peer-checked:bg-green-500 transition-colors dark:bg-gray-600'></div>
                <div className='absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform peer-checked:translate-x-5'></div>
              </div>
            </label>
          </div>
        </div>
      </details>

      {/* TMDB 配置 */}
      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          TMDB 配置
        </summary>
        <div className='mt-4 space-y-4'>
          <p className='text-xs text-amber-600 dark:text-amber-400'>
            由于国内网络环境限制，TMDB 服务通常需要配置代理后才能正常使用。
          </p>
          {/* TMDB API Key */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              TMDB API Key
            </label>
            <input
              type='text'
              placeholder='请输入 TMDB API Key（多个key用英文逗号分隔）'
              value={siteSettings.TMDBApiKey}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  TMDBApiKey: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置后首页将显示 TMDB 即将上映电影。支持配置多个 API
              Key（用英文逗号分隔）以实现轮询，避免单个 Key 请求限制。获取 API
              Key 请访问{' '}
              <a
                href='https://www.themoviedb.org/settings/api'
                target='_blank'
                rel='noopener noreferrer'
                className='text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300'
              >
                TMDB API 设置页面
              </a>
            </p>
          </div>

          {/* TMDB Proxy */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              TMDB 系统代理
            </label>
            <input
              type='text'
              placeholder='请输入代理地址（可选）'
              value={siteSettings.TMDBProxy}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  TMDBProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置代理服务器地址，用于访问 TMDB API（可选）
            </p>
          </div>

          {/* TMDB Reverse Proxy */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              TMDB 反代代理
            </label>
            <input
              type='text'
              placeholder='请输入反代 Base URL（可选）'
              value={siteSettings.TMDBReverseProxy}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  TMDBReverseProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置 TMDB 反向代理 Base URL（可选）
            </p>
          </div>

          {/* TMDB Image Base URL */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              TMDB 图片默认地址
            </label>
            <input
              type='text'
              placeholder='https://image.tmdb.org'
              value={siteSettings.TMDBImageBaseUrl}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  TMDBImageBaseUrl: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              用户未在本地数据源设置中配置 TMDB 图片地址时，图片默认使用该地址（默认
              https://image.tmdb.org）
            </p>
          </div>
        </div>
      </details>

      {/* 动漫/Bangumi 配置 */}
      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          动漫数据源配置
        </summary>
        <div className='mt-4 space-y-4'>
          <p className='text-xs text-amber-600 dark:text-amber-400'>
            Bangumi
            在部分国内网络环境下可能无法直连，可按部署环境选择合适的数据源。
          </p>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              默认动漫数据源
            </label>
            <div className='inline-flex rounded-lg bg-gray-100 p-1 dark:bg-gray-800'>
              {[
                { value: 'direct', label: '直连' },
                { value: 'server-proxy', label: '服务器代理' },
                { value: 'sakura', label: '镜像站' },
                { value: 'custom-baseurl', label: '自定义 Base URL' },
              ].map((option) => (
                <button
                  key={option.value}
                  type='button'
                  onClick={() =>
                    setSiteSettings((prev) => ({
                      ...prev,
                      BangumiDataSource:
                        option.value as SiteConfig['BangumiDataSource'],
                    }))
                  }
                  className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                    (siteSettings.BangumiDataSource || 'direct') ===
                    option.value
                      ? 'bg-white text-green-600 shadow-sm dark:bg-gray-700 dark:text-green-400'
                      : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              作为新用户本地设置的默认动漫数据源；用户仍可在本地网络配置中覆盖。
            </p>
          </div>

          {siteSettings.BangumiDataSource === 'custom-baseurl' && (
            <>
              <div>
                <label
                  htmlFor='bangumi-custom-base-url'
                  className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'
                >
                  动漫自定义 Base URL
                </label>
                <input
                  id='bangumi-custom-base-url'
                  type='text'
                  placeholder='例如: https://bangumi-proxy.example.com'
                  value={siteSettings.BangumiCustomBaseUrl || ''}
                  onChange={(e) =>
                    setSiteSettings((prev) => ({
                      ...prev,
                      BangumiCustomBaseUrl: e.target.value,
                    }))
                  }
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
                />
                <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                  自定义数据源使用的默认 API
                  地址，用户可在本地网络配置中覆盖。留空时使用
                  https://api.bgm.tv。
                </p>
              </div>
              <div>
                <label
                  htmlFor='bangumi-custom-image-base-url'
                  className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'
                >
                  动漫图片 Base URL
                </label>
                <input
                  id='bangumi-custom-image-base-url'
                  type='text'
                  placeholder='例如: https://bangumi-proxy.example.com'
                  value={siteSettings.BangumiCustomImageBaseUrl || ''}
                  onChange={(e) =>
                    setSiteSettings((prev) => ({
                      ...prev,
                      BangumiCustomImageBaseUrl: e.target.value,
                    }))
                  }
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
                />
                <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                  只填写图片代理的基础地址，原始图片地址由程序自动拼接。
                  用户可在本地网络配置中覆盖；留空时使用原始图片地址。
                </p>
              </div>
            </>
          )}

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Bangumi Base URL
            </label>
            <input
              type='text'
              placeholder='https://api.bgm.tv'
              value={siteSettings.BangumiApiBaseUrl || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  BangumiApiBaseUrl: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              用于服务器代理及番剧时刻表的 Bangumi API 请求，可填写官方或自建反代地址，例如
              https://api.bgm.tv。
            </p>
          </div>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Bangumi 图片 Base URL
            </label>
            <input
              type='text'
              placeholder='例如: https://proxy.example.com'
              value={siteSettings.BangumiImageBaseUrl || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  BangumiImageBaseUrl: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              用于服务器代理访问 Bangumi 图片。只需填写代理基础地址，请求格式为
              基础地址/原始图片完整 URL，留空时请求原始图片地址。
            </p>
          </div>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Bangumi 系统代理
            </label>
            <input
              type='text'
              placeholder='例如: http://127.0.0.1:7890'
              value={siteSettings.BangumiProxy || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  BangumiProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              用于服务器代理访问 Bangumi API。Cloudflare
              部署环境下不会使用该代理。
            </p>
          </div>

          <div>
            <label
              htmlFor='anime-schedule-data-source'
              className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'
            >
              时刻表数据源
            </label>
            <select
              id='anime-schedule-data-source'
              value={resolveAnimeScheduleDataSourceSetting(
                siteSettings.AnimeScheduleDataSource
              )}
              onChange={(event) => {
                const value = event.target.value;
                setSiteSettings((prev) => ({
                  ...prev,
                  AnimeScheduleDataSource:
                    resolveAnimeScheduleDataSourceSetting(value),
                }));
              }}
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            >
              <option value='anilist'>AniList（默认）</option>
              <option value='auto'>自动</option>
              <option value='bangumi'>Bangumi + LiveChart</option>
              <option value='yuc'>YUC（長門番堂）</option>
            </select>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              仅影响动漫时刻表，不影响每日放送卡片。保存后刷新页面生效。
            </p>
          </div>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              LiveChart 系统代理
            </label>
            <input
              type='text'
              placeholder='例如: http://127.0.0.1:7890'
              value={siteSettings.LiveChartProxy || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  LiveChartProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              用于服务器代理访问 LiveChart 番剧时刻表。留空则直连。
            </p>
          </div>

          <details
            onToggle={handleBangumiProxyScriptToggle}
            className='group rounded-lg border border-green-200 bg-green-50/60 p-4 dark:border-green-900/50 dark:bg-green-900/10'
          >
            <summary className='flex cursor-pointer list-none items-start justify-between gap-3'>
              <div className='min-w-0'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                  Bangumi Cloudflare Workers 代理脚本
                </label>
                <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                  复制后粘贴到 Cloudflare Workers，部署后的域名可填入
                  动漫自定义 Base URL、动漫图片 Base URL、Bangumi Base URL 和 Bangumi 图片 Base URL。
                </p>
              </div>
              <div className='flex shrink-0 items-center gap-2'>
                <button
                  type='button'
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCopyBangumiProxyScript();
                  }}
                  className='inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-green-700'
                >
                  <Copy className='h-3.5 w-3.5' />
                  {bangumiProxyScriptCopyLabel}
                </button>
                <ChevronDown className='h-4 w-4 text-green-600 transition-transform group-open:rotate-180 dark:text-green-400' />
              </div>
            </summary>
            <pre className='mt-3 max-h-48 overflow-auto rounded-lg border border-gray-200 bg-white p-3 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-300'>
              <code>{bangumiProxyScriptPreview}</code>
            </pre>
          </details>
        </div>
      </details>

      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          磁链配置
        </summary>
        <div className='mt-4 space-y-4'>
          <p className='text-xs text-amber-600 dark:text-amber-400'>
            由于国内网络环境限制，部分磁链搜索站点通常需要配置代理后才能正常访问。
          </p>
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              系统代理
            </label>
            <input
              type='text'
              placeholder='请输入代理地址（可选）'
              value={siteSettings.MagnetProxy || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  MagnetProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              用于访问磁链搜索站点的系统代理。Cloudflare
              部署环境下不会使用该代理。
            </p>
          </div>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Mikan 反代代理
            </label>
            <input
              type='text'
              placeholder='请输入 Mikan 反代 Base URL（可选）'
              value={siteSettings.MagnetMikanReverseProxy || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  MagnetMikanReverseProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置后将使用该地址替代默认的 Mikan 域名进行请求。
            </p>
          </div>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              动漫花园反代代理
            </label>
            <input
              type='text'
              placeholder='请输入动漫花园反代 Base URL（可选）'
              value={siteSettings.MagnetDmhyReverseProxy || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  MagnetDmhyReverseProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置后将使用该地址替代默认的动漫花园域名进行请求。
            </p>
          </div>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              ACG.RIP 反代代理
            </label>
            <input
              type='text'
              placeholder='请输入 ACG.RIP 反代 Base URL（可选）'
              value={siteSettings.MagnetAcgripReverseProxy || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  MagnetAcgripReverseProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置后将使用该地址替代默认的 ACG.RIP 域名进行请求。
            </p>
          </div>

          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Nyaa 反代代理
            </label>
            <input
              type='text'
              placeholder='请输入 Nyaa 反代 Base URL（可选）'
              value={siteSettings.MagnetNyaaReverseProxy || ''}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  MagnetNyaaReverseProxy: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置后将使用该地址替代默认的 Nyaa 域名进行请求。
            </p>
          </div>
        </div>
      </details>

      {/* Pansou 配置 */}
      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          Pansou 网盘搜索配置
        </summary>
        <div className='mt-4 space-y-4'>
          {/* Pansou API 地址 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Pansou API 地址
            </label>
            <input
              type='text'
              placeholder='请输入 Pansou API 地址，如：http://localhost:8888'
              value={siteSettings.PansouApiUrl}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  PansouApiUrl: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置 Pansou 服务器地址，用于网盘资源搜索。项目地址：{' '}
              <a
                href='https://github.com/fish2018/pansou'
                target='_blank'
                rel='noopener noreferrer'
                className='text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300'
              >
                https://github.com/fish2018/pansou
              </a>
            </p>
          </div>

          {/* Pansou 账号 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Pansou 账号（可选）
            </label>
            <input
              type='text'
              placeholder='如果 Pansou 启用了认证，请输入账号'
              value={siteSettings.PansouUsername}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  PansouUsername: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              如果 Pansou 服务启用了认证功能，需要提供账号密码
            </p>
          </div>

          {/* Pansou 密码 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Pansou 密码（可选）
            </label>
            <input
              type='password'
              placeholder='如果 Pansou 启用了认证，请输入密码'
              value={siteSettings.PansouPassword}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  PansouPassword: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              配置账号密码后，系统会自动登录并缓存 Token
            </p>
          </div>

          {/* 关键词屏蔽 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              关键词屏蔽（可选）
            </label>
            <input
              type='text'
              placeholder='多个关键词用中文或英文逗号分隔'
              value={siteSettings.PansouKeywordBlocklist}
              onChange={(e) =>
                setSiteSettings((prev) => ({
                  ...prev,
                  PansouKeywordBlocklist: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              设置后会过滤包含这些关键词的搜索结果
            </p>
          </div>
        </div>
      </details>

      {/* 评论功能配置 */}
      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          评论配置
        </summary>
        <div className='mt-4 space-y-4'>
          {/* 开启评论与相似推荐 */}
          <div>
            <div className='flex items-center justify-between'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                开启评论与相似推荐
              </label>
              <button
                type='button'
                onClick={() =>
                  handleCommentsToggle(!siteSettings.EnableComments)
                }
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                  siteSettings.EnableComments
                    ? buttonStyles.toggleOn
                    : buttonStyles.toggleOff
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full ${
                    buttonStyles.toggleThumb
                  } transition-transform ${
                    siteSettings.EnableComments
                      ? buttonStyles.toggleThumbOn
                      : buttonStyles.toggleThumbOff
                  }`}
                />
              </button>
            </div>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              开启后将显示豆瓣评论与相似推荐。评论为逆向抓取，请自行承担责任。
            </p>
          </div>
        </div>
      </details>

      {/* 流量统计配置 */}
      <details className='group rounded-lg border border-gray-200 p-4 dark:border-gray-700'>
        <summary className='flex cursor-pointer items-center justify-between font-medium text-gray-900 dark:text-gray-100'>
          <span className='flex items-center gap-2'>
            <BarChart3 className='h-5 w-5' />
            流量统计
          </span>
          <ChevronDown className='h-5 w-5 transition-transform group-open:rotate-180' />
        </summary>
        <div className='mt-4 space-y-4'>
          {/* 启用开关 */}
          <div className='flex items-center justify-between'>
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                启用流量统计
              </label>
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                开启后将在页面中注入统计脚本，支持 Umami、Google Analytics 和自定义代码
              </p>
            </div>
            <button
              type='button'
              onClick={() =>
                setSiteSettings((prev) => ({
                  ...prev,
                  AnalyticsEnabled: !prev.AnalyticsEnabled,
                }))
              }
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                siteSettings.AnalyticsEnabled
                  ? buttonStyles.toggleOn
                  : buttonStyles.toggleOff
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full ${
                  buttonStyles.toggleThumb
                } transition-transform ${
                  siteSettings.AnalyticsEnabled
                    ? buttonStyles.toggleThumbOn
                    : buttonStyles.toggleThumbOff
                }`}
              />
            </button>
          </div>

          {siteSettings.AnalyticsEnabled && (
            <>
              {/* 统计服务提供商 */}
              <div>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                  统计服务
                </label>
                <select
                  value={siteSettings.AnalyticsProvider}
                  onChange={(e) =>
                    setSiteSettings((prev) => ({
                      ...prev,
                      AnalyticsProvider: e.target.value as 'umami' | 'google' | 'clarity' | 'custom',
                    }))
                  }
                  className='mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
                >
                  <option value='umami'>Umami（开源，自托管）</option>
                  <option value='google'>Google Analytics</option>
                  <option value='clarity'>Microsoft Clarity（免费，热力图+会话回放）</option>
                  <option value='custom'>自定义代码</option>
                </select>
              </div>

              {siteSettings.AnalyticsProvider === 'umami' && (
                <>
                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                      Umami 脚本地址
                    </label>
                    <input
                      type='text'
                      value={siteSettings.AnalyticsScriptUrl}
                      onChange={(e) =>
                        setSiteSettings((prev) => ({
                          ...prev,
                          AnalyticsScriptUrl: e.target.value,
                        }))
                      }
                      placeholder='https://your-umami-server.com/script.js'
                      className='mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
                    />
                    <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                      Umami 实例的 script.js 完整 URL
                    </p>
                  </div>
                  <div>
                    <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                      网站 ID (Website ID)
                    </label>
                    <input
                      type='text'
                      value={siteSettings.AnalyticsWebsiteId}
                      onChange={(e) =>
                        setSiteSettings((prev) => ({
                          ...prev,
                          AnalyticsWebsiteId: e.target.value,
                        }))
                      }
                      placeholder='e.g. 12345678-abcd-efgh-ijkl-1234567890ab'
                      className='mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
                    />
                    <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                      在 Umami 后台添加网站后获取的 Website ID
                    </p>
                  </div>
                </>
              )}

              {siteSettings.AnalyticsProvider === 'google' && (
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                    Measurement ID
                  </label>
                  <input
                    type='text'
                    value={siteSettings.AnalyticsWebsiteId}
                    onChange={(e) =>
                      setSiteSettings((prev) => ({
                        ...prev,
                        AnalyticsWebsiteId: e.target.value,
                      }))
                    }
                    placeholder='G-XXXXXXXXXX'
                    className='mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
                  />
                  <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                    Google Analytics 4 的 Measurement ID，在 GA 后台「数据流」中获取
                  </p>
                </div>
              )}

              {siteSettings.AnalyticsProvider === 'clarity' && (
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                    Project ID
                  </label>
                  <input
                    type='text'
                    value={siteSettings.AnalyticsWebsiteId}
                    onChange={(e) =>
                      setSiteSettings((prev) => ({
                        ...prev,
                        AnalyticsWebsiteId: e.target.value,
                      }))
                    }
                    placeholder='e.g. abc1234567'
                    className='mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
                  />
                  <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                    Microsoft Clarity 的 Project ID，在 clarity.microsoft.com 项目设置中获取
                  </p>
                </div>
              )}

              {siteSettings.AnalyticsProvider === 'custom' && (
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                    自定义统计代码
                  </label>
                  <textarea
                    value={siteSettings.AnalyticsCustomScript}
                    onChange={(e) =>
                      setSiteSettings((prev) => ({
                        ...prev,
                        AnalyticsCustomScript: e.target.value,
                      }))
                    }
                    placeholder='粘贴完整的统计脚本代码，如百度统计、Plausible、51la 等...'
                    rows={6}
                    className='mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
                  />
                  <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                    支持任意第三方统计服务的脚本代码，将直接注入到页面 &lt;head&gt; 中
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </details>

      {/* 操作按钮 */}
      <div className='flex justify-end'>
        <button
          onClick={handleSave}
          disabled={isLoading('saveSiteConfig')}
          className={`px-4 py-2 ${
            isLoading('saveSiteConfig')
              ? buttonStyles.disabled
              : buttonStyles.success
          } rounded-lg transition-colors`}
        >
          {isLoading('saveSiteConfig') ? '保存中…' : '保存'}
        </button>
      </div>

      {/* 通用弹窗组件 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
      />

      {/* 开启评论确认弹窗 */}
      {showEnableCommentsModal &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => setShowEnableCommentsModal(false)}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-md w-full'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    开启评论与相似推荐功能
                  </h3>
                  <button
                    onClick={() => setShowEnableCommentsModal(false)}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <div className='bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <AlertTriangle className='w-5 h-5 text-yellow-600 dark:text-yellow-400' />
                      <span className='text-sm font-medium text-yellow-800 dark:text-yellow-300'>
                        重要提示
                      </span>
                    </div>
                    <p className='text-sm text-yellow-700 dark:text-yellow-400'>
                      评论功能为逆向抓取豆瓣评论数据，此功能仅供学习，开启后请自行承担相关责任和风险。
                    </p>
                  </div>
                </div>

                {/* 操作按钮 */}
                <div className='flex justify-end space-x-3'>
                  <button
                    onClick={() => setShowEnableCommentsModal(false)}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                  >
                    取消
                  </button>
                  <button
                    onClick={handleConfirmEnableComments}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.primary}`}
                  >
                    我已知晓，确认开启
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

// 注册配置组件
const RegistrationConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [showEnableRegistrationModal, setShowEnableRegistrationModal] =
    useState(false);
  const [registrationSettings, setRegistrationSettings] = useState<{
    EnableRegistration: boolean;
    RequireRegistrationInviteCode: boolean;
    RegistrationInviteCode: string;
    RegistrationRequireTurnstile: boolean;
    LoginRequireTurnstile: boolean;
    TurnstileSiteKey: string;
    TurnstileSecretKey: string;
    DefaultUserTags: string[];
    EnableOIDCLogin: boolean;
    EnableOIDCRegistration: boolean;
    OIDCIssuer: string;
    OIDCAuthorizationEndpoint: string;
    OIDCTokenEndpoint: string;
    OIDCUserInfoEndpoint: string;
    OIDCClientId: string;
    OIDCClientSecret: string;
    OIDCButtonText: string;
    OIDCMinTrustLevel: number;
  }>({
    EnableRegistration: false,
    RequireRegistrationInviteCode: false,
    RegistrationInviteCode: '',
    RegistrationRequireTurnstile: false,
    LoginRequireTurnstile: false,
    TurnstileSiteKey: '',
    TurnstileSecretKey: '',
    DefaultUserTags: [],
    EnableOIDCLogin: false,
    EnableOIDCRegistration: false,
    OIDCIssuer: '',
    OIDCAuthorizationEndpoint: '',
    OIDCTokenEndpoint: '',
    OIDCUserInfoEndpoint: '',
    OIDCClientId: '',
    OIDCClientSecret: '',
    OIDCButtonText: '',
    OIDCMinTrustLevel: 0,
  });

  useEffect(() => {
    if (config?.SiteConfig) {
      setRegistrationSettings({
        EnableRegistration: config.SiteConfig.EnableRegistration || false,
        RequireRegistrationInviteCode:
          config.SiteConfig.RequireRegistrationInviteCode || false,
        RegistrationInviteCode: config.SiteConfig.RegistrationInviteCode || '',
        RegistrationRequireTurnstile:
          config.SiteConfig.RegistrationRequireTurnstile || false,
        LoginRequireTurnstile: config.SiteConfig.LoginRequireTurnstile || false,
        TurnstileSiteKey: config.SiteConfig.TurnstileSiteKey || '',
        TurnstileSecretKey: config.SiteConfig.TurnstileSecretKey || '',
        DefaultUserTags: config.SiteConfig.DefaultUserTags || [],
        EnableOIDCLogin: config.SiteConfig.EnableOIDCLogin || false,
        EnableOIDCRegistration:
          config.SiteConfig.EnableOIDCRegistration || false,
        OIDCIssuer: config.SiteConfig.OIDCIssuer || '',
        OIDCAuthorizationEndpoint:
          config.SiteConfig.OIDCAuthorizationEndpoint || '',
        OIDCTokenEndpoint: config.SiteConfig.OIDCTokenEndpoint || '',
        OIDCUserInfoEndpoint: config.SiteConfig.OIDCUserInfoEndpoint || '',
        OIDCClientId: config.SiteConfig.OIDCClientId || '',
        OIDCClientSecret: config.SiteConfig.OIDCClientSecret || '',
        OIDCButtonText: config.SiteConfig.OIDCButtonText || '',
        OIDCMinTrustLevel: config.SiteConfig.OIDCMinTrustLevel ?? 0,
      });
    }
  }, [config]);

  // 处理注册开关变化
  const handleRegistrationToggle = (checked: boolean) => {
    if (checked) {
      setShowEnableRegistrationModal(true);
    } else {
      setRegistrationSettings((prev) => ({
        ...prev,
        EnableRegistration: false,
      }));
    }
  };

  // 确认开启注册
  const handleConfirmEnableRegistration = () => {
    setRegistrationSettings((prev) => ({
      ...prev,
      EnableRegistration: true,
    }));
    setShowEnableRegistrationModal(false);
  };

  // 保存注册配置
  const handleSave = async () => {
    await withLoading('saveRegistrationConfig', async () => {
      try {
        if (!config) {
          throw new Error('配置未加载');
        }

        if (
          registrationSettings.RequireRegistrationInviteCode &&
          !registrationSettings.RegistrationInviteCode.trim()
        ) {
          throw new Error('已开启注册邀请码时，邀请码不能为空');
        }

        // 合并站点配置和注册配置
        const updatedSiteConfig = {
          ...config.SiteConfig,
          ...registrationSettings,
          RegistrationInviteCode:
            registrationSettings.RegistrationInviteCode.trim(),
        };

        const resp = await fetch('/api/admin/site', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedSiteConfig),
        });

        if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          throw new Error(data.error || `保存失败: ${resp.status}`);
        }

        showSuccess('保存成功, 请刷新页面', showAlert);
        await refreshConfig();
      } catch (err) {
        showError(err instanceof Error ? err.message : '保存失败', showAlert);
        throw err;
      }
    });
  };

  if (!config) {
    return (
      <div className='text-center text-gray-500 dark:text-gray-400'>
        加载中...
      </div>
    );
  }

  return (
    <div className='space-y-6'>
      {/* 注册相关配置 */}
      <div className='space-y-4'>
        <h3 className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
          注册配置
        </h3>

        <details
          open
          className='pt-4 border-t border-gray-200 dark:border-gray-700'
        >
          <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
            基础注册设置
          </summary>
          <div className='mt-4 space-y-4'>
            <div>
              <div className='flex items-center justify-between'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  开启注册
                </label>
                <button
                  type='button'
                  onClick={() =>
                    handleRegistrationToggle(
                      !registrationSettings.EnableRegistration
                    )
                  }
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                    registrationSettings.EnableRegistration
                      ? buttonStyles.toggleOn
                      : buttonStyles.toggleOff
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full ${
                      buttonStyles.toggleThumb
                    } transition-transform ${
                      registrationSettings.EnableRegistration
                        ? buttonStyles.toggleThumbOn
                        : buttonStyles.toggleThumbOff
                    }`}
                  />
                </button>
              </div>
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                开启后登录页面将显示注册按钮，允许用户自行注册账号。
              </p>
            </div>

            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                默认用户组
              </label>
              <select
                value={
                  registrationSettings.DefaultUserTags &&
                  registrationSettings.DefaultUserTags.length > 0
                    ? registrationSettings.DefaultUserTags[0]
                    : ''
                }
                onChange={(e) => {
                  const value = e.target.value;
                  setRegistrationSettings((prev) => ({
                    ...prev,
                    DefaultUserTags: value ? [value] : [],
                  }));
                }}
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
              >
                <option value=''>无用户组（无限制）</option>
                {config?.UserConfig?.Tags &&
                  config.UserConfig.Tags.map((tag) => (
                    <option key={tag.name} value={tag.name}>
                      {tag.name}
                      {tag.enabledApis && tag.enabledApis.length > 0
                        ? ` (${tag.enabledApis.length} 个源)`
                        : ''}
                    </option>
                  ))}
              </select>
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                新注册的用户将自动分配到选中的用户组，选择"无用户组"为无限制
              </p>
            </div>
          </div>
        </details>

        <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
          <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
            安全设置
          </summary>
          <div className='mt-4 space-y-4'>
            <div>
              <div className='flex items-center justify-between'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  要求注册邀请码
                </label>
                <button
                  type='button'
                  onClick={() =>
                    setRegistrationSettings((prev) => ({
                      ...prev,
                      RequireRegistrationInviteCode:
                        !prev.RequireRegistrationInviteCode,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                    registrationSettings.RequireRegistrationInviteCode
                      ? buttonStyles.toggleOn
                      : buttonStyles.toggleOff
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full ${
                      buttonStyles.toggleThumb
                    } transition-transform ${
                      registrationSettings.RequireRegistrationInviteCode
                        ? buttonStyles.toggleThumbOn
                        : buttonStyles.toggleThumbOff
                    }`}
                  />
                </button>
              </div>
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                开启后，普通注册必须填写管理员设置的统一邀请码。
              </p>
            </div>

            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                通用注册邀请码
              </label>
              <input
                type='text'
                placeholder='请输入通用注册邀请码'
                value={registrationSettings.RegistrationInviteCode || ''}
                onChange={(e) =>
                  setRegistrationSettings((prev) => ({
                    ...prev,
                    RegistrationInviteCode: e.target.value,
                  }))
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                仅普通注册生效；开启邀请码注册时不能为空。
              </p>
            </div>

            <div>
              <div className='flex items-center justify-between'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  注册启用Cloudflare Turnstile
                </label>
                <button
                  type='button'
                  disabled={
                    !registrationSettings.TurnstileSiteKey ||
                    !registrationSettings.TurnstileSecretKey
                  }
                  onClick={() =>
                    setRegistrationSettings((prev) => ({
                      ...prev,
                      RegistrationRequireTurnstile:
                        !prev.RegistrationRequireTurnstile,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                    !registrationSettings.TurnstileSiteKey ||
                    !registrationSettings.TurnstileSecretKey
                      ? 'opacity-50 cursor-not-allowed bg-gray-300 dark:bg-gray-600'
                      : registrationSettings.RegistrationRequireTurnstile
                      ? buttonStyles.toggleOn
                      : buttonStyles.toggleOff
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full ${
                      buttonStyles.toggleThumb
                    } transition-transform ${
                      registrationSettings.RegistrationRequireTurnstile
                        ? buttonStyles.toggleThumbOn
                        : buttonStyles.toggleThumbOff
                    }`}
                  />
                </button>
              </div>
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                开启后注册时需要通过Cloudflare Turnstile人机验证。
                {(!registrationSettings.TurnstileSiteKey ||
                  !registrationSettings.TurnstileSecretKey) && (
                  <span className='text-orange-500 dark:text-orange-400'>
                    {' '}
                    需要先配置Site Key和Secret Key才能启用。
                  </span>
                )}
              </p>
            </div>

            <div>
              <div className='flex items-center justify-between'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  登录启用Cloudflare Turnstile
                </label>
                <button
                  type='button'
                  disabled={
                    !registrationSettings.TurnstileSiteKey ||
                    !registrationSettings.TurnstileSecretKey
                  }
                  onClick={() =>
                    setRegistrationSettings((prev) => ({
                      ...prev,
                      LoginRequireTurnstile: !prev.LoginRequireTurnstile,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                    !registrationSettings.TurnstileSiteKey ||
                    !registrationSettings.TurnstileSecretKey
                      ? 'opacity-50 cursor-not-allowed bg-gray-300 dark:bg-gray-600'
                      : registrationSettings.LoginRequireTurnstile
                      ? buttonStyles.toggleOn
                      : buttonStyles.toggleOff
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full ${
                      buttonStyles.toggleThumb
                    } transition-transform ${
                      registrationSettings.LoginRequireTurnstile
                        ? buttonStyles.toggleThumbOn
                        : buttonStyles.toggleThumbOff
                    }`}
                  />
                </button>
              </div>
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                开启后登录时需要通过Cloudflare Turnstile人机验证。
                {(!registrationSettings.TurnstileSiteKey ||
                  !registrationSettings.TurnstileSecretKey) && (
                  <span className='text-orange-500 dark:text-orange-400'>
                    {' '}
                    需要先配置Site Key和Secret Key才能启用。
                  </span>
                )}
              </p>
            </div>

            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                Cloudflare Turnstile Site Key
              </label>
              <input
                type='text'
                placeholder='请输入Cloudflare Turnstile Site Key'
                value={registrationSettings.TurnstileSiteKey || ''}
                onChange={(e) =>
                  setRegistrationSettings((prev) => ({
                    ...prev,
                    TurnstileSiteKey: e.target.value,
                  }))
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                在Cloudflare Dashboard中获取的Site Key（公钥）
              </p>
            </div>

            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                Cloudflare Turnstile Secret Key
              </label>
              <input
                type='password'
                placeholder='请输入Cloudflare Turnstile Secret Key'
                value={registrationSettings.TurnstileSecretKey || ''}
                onChange={(e) =>
                  setRegistrationSettings((prev) => ({
                    ...prev,
                    TurnstileSecretKey: e.target.value,
                  }))
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                在Cloudflare Dashboard中获取的Secret Key（私钥），用于服务端验证
              </p>
            </div>
          </div>
        </details>
      </div>

      {/* OIDC配置 */}
      <details className='pt-4 border-t border-gray-200 dark:border-gray-700'>
        <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
          OIDC配置
        </summary>
        <div className='mt-4 space-y-4'>
          {/* 启用OIDC登录 */}
          <div>
            <div className='flex items-center justify-between'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                启用OIDC登录
              </label>
              <button
                type='button'
                onClick={() =>
                  setRegistrationSettings((prev) => ({
                    ...prev,
                    EnableOIDCLogin: !prev.EnableOIDCLogin,
                  }))
                }
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                  registrationSettings.EnableOIDCLogin
                    ? buttonStyles.toggleOn
                    : buttonStyles.toggleOff
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full ${
                    buttonStyles.toggleThumb
                  } transition-transform ${
                    registrationSettings.EnableOIDCLogin
                      ? buttonStyles.toggleThumbOn
                      : buttonStyles.toggleThumbOff
                  }`}
                />
              </button>
            </div>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              开启后登录页面将显示OIDC登录按钮
            </p>
          </div>

          {/* 启用OIDC注册 */}
          <div>
            <div className='flex items-center justify-between'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                启用OIDC注册
              </label>
              <button
                type='button'
                onClick={() =>
                  setRegistrationSettings((prev) => ({
                    ...prev,
                    EnableOIDCRegistration: !prev.EnableOIDCRegistration,
                  }))
                }
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                  registrationSettings.EnableOIDCRegistration
                    ? buttonStyles.toggleOn
                    : buttonStyles.toggleOff
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full ${
                    buttonStyles.toggleThumb
                  } transition-transform ${
                    registrationSettings.EnableOIDCRegistration
                      ? buttonStyles.toggleThumbOn
                      : buttonStyles.toggleThumbOff
                  }`}
                />
              </button>
            </div>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              开启后允许通过OIDC方式注册新用户（需要先启用OIDC登录）
            </p>
          </div>

          {/* OIDC Issuer */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              OIDC Issuer URL（可选）
            </label>
            <div className='flex flex-col sm:flex-row gap-2'>
              <input
                type='text'
                placeholder='https://your-oidc-provider.com/realms/your-realm'
                value={registrationSettings.OIDCIssuer || ''}
                onChange={(e) =>
                  setRegistrationSettings((prev) => ({
                    ...prev,
                    OIDCIssuer: e.target.value,
                  }))
                }
                className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
              />
              <button
                type='button'
                onClick={async () => {
                  if (!registrationSettings.OIDCIssuer) {
                    showError('请先输入Issuer URL', showAlert);
                    return;
                  }

                  await withLoading('oidcDiscover', async () => {
                    try {
                      const res = await fetch('/api/admin/oidc-discover', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          issuerUrl: registrationSettings.OIDCIssuer,
                        }),
                      });

                      if (!res.ok) {
                        const data = await res.json().catch(() => ({}));
                        throw new Error(data.error || '获取配置失败');
                      }

                      const data = await res.json();
                      setRegistrationSettings((prev) => ({
                        ...prev,
                        OIDCAuthorizationEndpoint:
                          data.authorization_endpoint || '',
                        OIDCTokenEndpoint: data.token_endpoint || '',
                        OIDCUserInfoEndpoint: data.userinfo_endpoint || '',
                      }));
                      showSuccess('自动发现成功', showAlert);
                    } catch (error) {
                      const errorMessage =
                        error instanceof Error
                          ? error.message
                          : '自动发现失败，请手动配置端点';
                      showError(errorMessage, showAlert);
                      throw error;
                    }
                  });
                }}
                disabled={isLoading('oidcDiscover')}
                className={`px-4 py-2 ${
                  isLoading('oidcDiscover')
                    ? buttonStyles.disabled
                    : buttonStyles.primary
                } rounded-lg whitespace-nowrap sm:w-auto w-full`}
              >
                {isLoading('oidcDiscover') ? '发现中...' : '自动发现'}
              </button>
            </div>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              OIDC提供商的Issuer URL，填写后可点击"自动发现"按钮自动获取端点配置
            </p>
          </div>

          {/* Authorization Endpoint */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Authorization Endpoint（授权端点）
            </label>
            <input
              type='text'
              placeholder='https://your-oidc-provider.com/realms/your-realm/protocol/openid-connect/auth'
              value={registrationSettings.OIDCAuthorizationEndpoint || ''}
              onChange={(e) =>
                setRegistrationSettings((prev) => ({
                  ...prev,
                  OIDCAuthorizationEndpoint: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              用户授权的端点URL
            </p>
          </div>

          {/* Token Endpoint */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              Token Endpoint（Token端点）
            </label>
            <input
              type='text'
              placeholder='https://your-oidc-provider.com/realms/your-realm/protocol/openid-connect/token'
              value={registrationSettings.OIDCTokenEndpoint || ''}
              onChange={(e) =>
                setRegistrationSettings((prev) => ({
                  ...prev,
                  OIDCTokenEndpoint: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              交换授权码获取token的端点URL
            </p>
          </div>

          {/* UserInfo Endpoint */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              UserInfo Endpoint（用户信息端点）
            </label>
            <input
              type='text'
              placeholder='https://your-oidc-provider.com/realms/your-realm/protocol/openid-connect/userinfo'
              value={registrationSettings.OIDCUserInfoEndpoint || ''}
              onChange={(e) =>
                setRegistrationSettings((prev) => ({
                  ...prev,
                  OIDCUserInfoEndpoint: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              获取用户信息的端点URL
            </p>
          </div>

          {/* OIDC Client ID */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              OIDC Client ID
            </label>
            <input
              type='text'
              placeholder='请输入Client ID'
              value={registrationSettings.OIDCClientId || ''}
              onChange={(e) =>
                setRegistrationSettings((prev) => ({
                  ...prev,
                  OIDCClientId: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              在OIDC提供商处注册应用后获得的Client ID
            </p>
          </div>

          {/* OIDC Client Secret */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              OIDC Client Secret
            </label>
            <input
              type='password'
              placeholder='请输入Client Secret'
              value={registrationSettings.OIDCClientSecret || ''}
              onChange={(e) =>
                setRegistrationSettings((prev) => ({
                  ...prev,
                  OIDCClientSecret: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              在OIDC提供商处注册应用后获得的Client Secret
            </p>
          </div>

          {/* OIDC Redirect URI - 只读显示 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              OIDC Redirect URI（回调地址）
            </label>
            <div className='relative'>
              <input
                type='text'
                readOnly
                value={
                  typeof window !== 'undefined'
                    ? `${
                        (window as any).RUNTIME_CONFIG?.SITE_BASE ||
                        window.location.origin
                      }/api/auth/oidc/callback`
                    : ''
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 cursor-default'
              />
              <button
                type='button'
                onClick={() => {
                  const uri = `${
                    (window as any).RUNTIME_CONFIG?.SITE_BASE ||
                    window.location.origin
                  }/api/auth/oidc/callback`;
                  navigator.clipboard.writeText(uri);
                  showSuccess('已复制到剪贴板', showAlert);
                }}
                className='absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1 text-xs bg-green-600 text-white rounded hover:bg-green-700 transition-colors'
              >
                复制
              </button>
            </div>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              这是系统自动生成的回调地址，基于环境变量SITE_BASE。请在OIDC提供商（如Keycloak、Auth0等）的应用配置中添加此地址作为允许的重定向URI
            </p>
          </div>

          {/* OIDC登录按钮文字 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              OIDC登录按钮文字
            </label>
            <input
              type='text'
              placeholder='使用OIDC登录'
              value={registrationSettings.OIDCButtonText || ''}
              onChange={(e) =>
                setRegistrationSettings((prev) => ({
                  ...prev,
                  OIDCButtonText: e.target.value,
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              自定义OIDC登录按钮显示的文字,如"使用企业账号登录"、"使用SSO登录"等。留空则显示默认文字"使用OIDC登录"
            </p>
          </div>

          {/* OIDC最低信任等级 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              最低信任等级
            </label>
            <input
              type='number'
              min='0'
              max='4'
              placeholder='0'
              value={
                registrationSettings.OIDCMinTrustLevel === 0
                  ? ''
                  : registrationSettings.OIDCMinTrustLevel
              }
              onChange={(e) =>
                setRegistrationSettings((prev) => ({
                  ...prev,
                  OIDCMinTrustLevel:
                    e.target.value === '' ? 0 : parseInt(e.target.value),
                }))
              }
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-green-500 focus:border-transparent'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              仅LinuxDo网站有效。设置为0时不判断，1-4表示最低信任等级要求
            </p>
          </div>
        </div>
      </details>

      {/* 操作按钮 */}
      <div className='flex justify-end'>
        <button
          onClick={handleSave}
          disabled={isLoading('saveRegistrationConfig')}
          className={`px-4 py-2 ${
            isLoading('saveRegistrationConfig')
              ? buttonStyles.disabled
              : buttonStyles.success
          } rounded-lg transition-colors`}
        >
          {isLoading('saveRegistrationConfig') ? '保存中…' : '保存'}
        </button>
      </div>

      {/* 通用弹窗组件 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
      />

      {/* 开启注册确认弹窗 */}
      {showEnableRegistrationModal &&
        createPortal(
          <div
            className='fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4'
            onClick={() => setShowEnableRegistrationModal(false)}
          >
            <div
              className='bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-md w-full'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex items-center justify-between mb-6'>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    开启注册功能
                  </h3>
                  <button
                    onClick={() => setShowEnableRegistrationModal(false)}
                    className='text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors'
                  >
                    <svg
                      className='w-6 h-6'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <div className='bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <AlertTriangle className='w-5 h-5 text-yellow-600 dark:text-yellow-400' />
                      <span className='text-sm font-medium text-yellow-800 dark:text-yellow-300'>
                        安全提示
                      </span>
                    </div>
                    <p className='text-sm text-yellow-700 dark:text-yellow-400'>
                      为了您的安全和避免潜在的法律风险,如果您的网站部署在公网不建议开启。
                    </p>
                  </div>
                </div>

                {/* 操作按钮 */}
                <div className='flex justify-end space-x-3'>
                  <button
                    onClick={() => setShowEnableRegistrationModal(false)}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.secondary}`}
                  >
                    取消
                  </button>
                  <button
                    onClick={handleConfirmEnableRegistration}
                    className={`px-6 py-2.5 text-sm font-medium ${buttonStyles.primary}`}
                  >
                    我已知晓，确认开启
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

// 自定义去广告配置组件
// 默认去广告代码
const defaultAdFilterCode = `function filterAdsFromM3U8(type: string, m3u8Content: string): string {
  if (!m3u8Content) return '';

  // 广告关键字列表
  const adKeywords = [
    'sponsor',
    '/ad/',
    '/ads/',
    'advert',
    'advertisement',
    '/adjump',
    'redtraffic'
  ];

  // 按行分割M3U8内容
  const lines = m3u8Content.split('\\n');
  const filteredLines = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // 跳过 #EXT-X-DISCONTINUITY 标识
    if (line.includes('#EXT-X-DISCONTINUITY')) {
      i++;
      continue;
    }

    // 如果是 EXTINF 行，检查下一行 URL 是否包含广告关键字
    if (line.includes('#EXTINF:')) {
      // 检查下一行 URL 是否包含广告关键字
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const containsAdKeyword = adKeywords.some(keyword =>
          nextLine.toLowerCase().includes(keyword.toLowerCase())
        );

        if (containsAdKeyword) {
          // 跳过 EXTINF 行和 URL 行
          i += 2;
          continue;
        }
      }
    }

    // 保留当前行
    filteredLines.push(line);
    i++;
  }

  return filteredLines.join('\\n');
}`;

const CustomAdFilterConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  // 移除 TypeScript 类型注解，转换为纯 JavaScript
  const removeTypeAnnotations = (code: string): string => {
    return (
      code
        // 移除函数参数的类型注解：name: type
        .replace(
          /(\w+)\s*:\s*(string|number|boolean|any|void|never|unknown|object)\s*([,)])/g,
          '$1$3'
        )
        // 移除函数返回值类型注解：): type {
        .replace(
          /\)\s*:\s*(string|number|boolean|any|void|never|unknown|object)\s*\{/g,
          ') {'
        )
        // 移除变量声明的类型注解：const name: type =
        .replace(
          /(const|let|var)\s+(\w+)\s*:\s*(string|number|boolean|any|void|never|unknown|object)\s*=/g,
          '$1 $2 ='
        )
    );
  };

  const saved = config?.SiteConfig.CustomAdFilterCode || defaultAdFilterCode;
  const version = config?.SiteConfig.CustomAdFilterVersion;
  const [draft, setDraft] = useState<string | null>(null);
  const [wrong, setWrong] = useState('');
  const [saving, setSaving] = useState(false);
  const code = draft ?? saved;

  const save = async () => {
    try {
      new Function(
        'type',
        'm3u8Content',
        `${removeTypeAnnotations(
          code
        )}\nreturn filterAdsFromM3U8(type, m3u8Content);`
      );
    } catch (error) {
      setWrong((error as Error).message);
      toast('程式有錯，還沒儲存', { bad: true });
      return;
    }
    setWrong('');
    setSaving(true);
    const done = await postAdmin('/api/admin/site', {
      ...config?.SiteConfig,
      CustomAdFilterCode: code,
      CustomAdFilterVersion: Date.now(),
    });
    if (done) {
      await refreshConfig();
      setDraft(null);
      toast('已經儲存，使用者重新整理後就會套用');
    }
    setSaving(false);
  };

  const useDefault = async () => {
    const sure = await confirmBox({
      title: '換回預設的去廣告程式？',
      text: '你寫的內容會被蓋掉。想留著的話，先複製到別的地方。',
      yes: '換回預設',
      danger: true,
    });
    if (!sure) return;
    setDraft(defaultAdFilterCode);
    setWrong('');
    toast('換回預設了，按「儲存」才會生效');
  };

  return (
    <>
      <AdminHead sub='拿掉影片來源塞在片子裡的廣告，全站的人都套用' />
      <div className='ui-ab-b'>
        <div className='ui-ab-2'>
          <div className='ui-ab-b'>
            {wrong && (
              <Note kind='bad' title='程式有錯，還沒儲存'>
                <span translate='no'>{wrong}</span>
              </Note>
            )}
            <Area
              label='去廣告程式'
              className='ui-ab-code'
              rows={24}
              wrap='off'
              spellCheck={false}
              autoCapitalize='none'
              translate='no'
              value={code}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className='ui-ab-ver'>
              <small>
                {version
                  ? `現在用的是 ${whenText(version)} 存的版本`
                  : '現在用的是預設的程式'}
              </small>
              <Btn
                sm
                icon={RotateCcw}
                disabled={code === defaultAdFilterCode}
                onClick={useDefault}
              >
                還原成預設
              </Btn>
            </div>
            <SaveBar
              changes={code !== saved}
              busy={saving}
              onSave={save}
              onReset={() => {
                setDraft(null);
                setWrong('');
              }}
            />
          </div>
          <aside className='ui-ab-b ui-ab-s'>
            <h3 className='ui-lt'>寫的時候注意</h3>
            <ol className='ui-ab-ol'>
              <li>
                名稱要是 <code>filterAdsFromM3U8</code>，不能改。
              </li>
              <li>
                <code>type</code> 是影片來源的代號，<code>m3u8Content</code>{' '}
                是播放清單的內容。
              </li>
              <li>最後要回傳處理好的播放清單。</li>
              <li>可以用 TypeScript 寫，儲存時會自動轉換。</li>
            </ol>
            <h3 className='ui-lt'>儲存以後</h3>
            <p className='ui-dim'>
              會先檢查語法，寫錯就不會存，也會告訴你哪裡錯。存好後，使用者重新整理就換成新的。
            </p>
          </aside>
        </div>
      </div>
    </>
  );
};
// 小雅配置组件

const SuwayomiConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.SuwayomiConfig;
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    serverURL: saved?.ServerURL || '',
    authMode: saved?.AuthMode || 'none',
    username: saved?.Username || '',
    password: saved?.Password || '',
    defaultLang: saved?.DefaultLang || 'zh',
    maxSources: String(saved?.MaxSources || 10),
  });
  const { busy, run } = useTask();
  const { serverURL, authMode, username, password, defaultLang } = draft;
  const login = {
    ServerURL: serverURL,
    AuthMode: authMode,
    Username: username,
    Password: password,
    DefaultLang: defaultLang,
  };
  const test = useTest(JSON.stringify(login), '連不上', HOST_HINT);
  const [agreeing, setAgreeing] = useState(false);
  const [sourceCount, setSourceCount] = useState('');

  useEffect(() => {
    if (!saved?.Enabled) return;
    fetch('/api/admin/manga-sources')
      .then((response) => response.json())
      .then(({ sources }: { sources: { enabled: boolean }[] }) =>
        setSourceCount(
          `${sources.length} 個來源，開放了 ${
            sources.filter((item) => item.enabled).length
          } 個。`
        )
      )
      .catch(() => {
        // 這裡只是順便寫有幾個，讀不到就不寫，點進去會說原因
      });
  }, [saved?.Enabled]);

  const handleTest = () =>
    test.run(async () => {
      const { message } = await sendJson<{ message?: string }>(
        '/api/admin/suwayomi',
        login
      );
      const count = message?.match(/\d+/)?.[0];
      return {
        title: '已連上',
        sub: count && (
          <>
            這個語言有 <span className='ui-num'>{count}</span> 個來源可以用
          </>
        ),
      };
    });

  const handleSave = async () => {
    if (!(await okToSave(changed('serverURL') && !!serverURL, test.result))) {
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/config', {
        ...config,
        SuwayomiConfig: {
          Enabled: draft.enabled,
          ServerURL: serverURL,
          AuthMode: authMode,
          Username: authMode === 'none' ? '' : username,
          Password: authMode === 'none' ? '' : password,
          DefaultLang: defaultLang || 'zh',
          // 刻意不送 SourceIds：開放哪些來源由「管理漫畫來源」即時維護，
          // 後端會保留現值；這裡的是打開頁面時的舊值，送出去會蓋掉
          MaxSources: Math.max(1, parseInt(draft.maxSources) || 10),
        },
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const account = (
    <div className='ui-ab-f ui-c2'>
      <Field
        label='帳號'
        autoComplete='off'
        value={username}
        onChange={(event) => set({ username: event.target.value })}
      />
      <Secret
        label='密碼'
        value={password}
        onChange={(value) => set({ password: value })}
      />
    </div>
  );

  return (
    <>
      <AdminHead sub='漫畫從哪一台伺服器來' />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '架一台 Suwayomi，並在裡面裝好漫畫擴充。',
                '把它的網址貼到「伺服器網址」。',
                '測試連線後，到「漫畫來源」挑要開放哪幾個。',
              ]}
            </Steps>
            <p className='ui-dim'>
              這裡填的會優先使用。沒填時，才用架站時的環境變數。
            </p>
            <List title='相關'>
              <Li icon={BookImage} name='看看漫畫首頁' href='/manga' />
            </List>
          </>
        }
      >
        <List>
          <Sw
            name='開放漫畫'
            sub='關掉後，全站都看不到漫畫'
            checked={draft.enabled}
            onChange={(enabled) =>
              enabled ? setAgreeing(true) : set({ enabled })
            }
          />
        </List>
        <div className='ui-ab-f'>
          <Field
            label='伺服器網址'
            type='url'
            hint='你架的 Suwayomi 網址，只填到網域就好，後面不用加'
            placeholder='https://manga.example.com'
            value={serverURL}
            onChange={(event) => set({ serverURL: event.target.value })}
          />
          <Pick
            label='這台伺服器怎麼登入'
            value={authMode}
            options={[
              { value: 'none', label: '不用登入' },
              { value: 'basic_auth', label: '瀏覽器跳出帳密框', body: account },
              { value: 'simple_login', label: '網頁登入', body: account },
            ]}
            onChange={(value) => set({ authMode: value })}
          />
        </div>
        <TestRow
          result={test.result}
          busy={test.busy}
          idleSub={serverURL ? undefined : '填好網址再按'}
          disabled={!serverURL}
          onTest={() => void handleTest()}
        />
        <List title='來源'>
          <Li
            icon={Library}
            name='漫畫來源'
            sub={
              saved?.Enabled
                ? `${sourceCount}在這裡開關、測試、看誰比較穩`
                : '先開放漫畫並儲存，這裡才列得出來源'
            }
            href='/admin?s=manga&p=sources'
          />
        </List>
        <Fold title='進階' sub='語言、搜尋範圍'>
          <div className='ui-ab-f ui-c2'>
            <Field
              label='漫畫語言'
              hint='先列出這個語言的來源，中文填 zh'
              placeholder='zh'
              value={defaultLang}
              onChange={(event) => set({ defaultLang: event.target.value })}
            />
            <Unit
              label='一次搜尋最多查幾個來源'
              unit='個'
              hint='越多找得越全，也越慢。最少 1 個'
              min={1}
              value={draft.maxSources}
              onChange={(maxSources) => set({ maxSources })}
            />
          </div>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
      <Agree
        name='漫畫'
        open={agreeing}
        onClose={() => setAgreeing(false)}
        onAgree={() => set({ enabled: true })}
      />
    </>
  );
};

const BOOK_LOGIN = { none: '不用', basic: '帳號密碼', header: '自訂標頭' };

const normalizeBookSource = (source: BookSource, index: number) => ({
  id: source.id?.trim() || `source_${index + 1}`,
  name: source.name?.trim() || `書庫 ${index + 1}`,
  type: 'opds' as const,
  url: source.url?.trim() || '',
  enabled: source.enabled !== false,
  authMode: source.authMode || 'none',
  username: source.authMode === 'none' ? '' : source.username?.trim() || '',
  password: source.authMode === 'none' ? '' : source.password || '',
  headerName:
    source.authMode === 'header' ? source.headerName?.trim() || '' : '',
  headerValue: source.authMode === 'header' ? source.headerValue || '' : '',
  searchTemplate: source.searchTemplate?.trim() || '',
  preferFormat: source.preferFormat?.length
    ? source.preferFormat
    : (['epub', 'pdf'] as ('epub' | 'pdf')[]),
  language: source.language?.trim() || '',
});

/** 目錄、搜尋各自拿不拿得到 */
const testBookSource = async (source: BookSource) => {
  const { results } = await sendJson<{
    results: {
      capability: { catalogSupported: boolean; searchSupported: boolean };
    }[];
  }>('/api/admin/opds', {
    Enabled: true,
    CacheTTL: 600_000,
    Sources: [source],
  }).catch((error) => {
    // 訊息只寫幾個可用，真正的原因在這一筆裡
    const why = error.data?.results?.[0]?.capability?.lastError;
    throw why ? new Error(why) : error;
  });
  const { catalogSupported, searchSupported } = results[0].capability;
  if (catalogSupported && searchSupported) {
    return { title: '目錄、搜尋', sub: '目錄和搜尋都可以用' };
  }
  return catalogSupported
    ? { title: '只有目錄', sub: '目錄可以用，這個書庫沒有提供搜尋' }
    : { title: '只有搜尋', sub: '搜尋可以用，拿不到目錄' };
};

const OPDSConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.OPDSConfig;
  const sources = (saved?.Sources || []).map(normalizeBookSource);
  const subscriptions = saved?.LegadoSubscriptions || [];
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    minutes: String((saved?.CacheTTL || 600_000) / 60_000),
  });
  const { busy, run } = useTask();
  const { results, check } = useChecks();
  const editing = useEditing<BookSource>();
  const source = editing.draft;
  const test = useTest(JSON.stringify(source), '連不上', HOST_HINT);
  const [agreeing, setAgreeing] = useState(false);
  const [legado, setLegado] = useState({ name: '', url: '' });

  const checkSource = (item: BookSource) =>
    void check(item.id, () => testBookSource(item));

  const checkAll = useRef(() => sources.forEach(checkSource));
  useEffect(() => checkAll.current(), []);

  /** 只換掉給的那幾項，其他照存過的，不會把改到一半的也存進去 */
  const save = async (
    patch: Partial<NonNullable<AdminConfig['OPDSConfig']>>
  ) => {
    await sendJson('/api/admin/config', {
      ...config,
      OPDSConfig: {
        Enabled: saved?.Enabled || false,
        CacheTTL: saved?.CacheTTL || 600_000,
        Sources: sources.filter((item) => !!item.url),
        LegadoSubscriptions: subscriptions,
        ...patch,
      },
    });
  };

  const handleSave = () =>
    run('save', '沒有儲存成功', async () => {
      await save({
        Enabled: draft.enabled,
        CacheTTL: Math.max(
          60_000,
          Math.round(parseFloat(draft.minutes) * 60_000) || 600_000
        ),
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });

  const addSource = () => {
    let number = sources.length + 1;
    while (sources.some((item) => item.id === `source_${number}`)) number += 1;
    editing.open(
      normalizeBookSource(
        { id: `source_${number}`, name: `書庫 ${number}`, url: '' },
        number - 1
      )
    );
  };

  const saveSource = async () => {
    if (!source) return;
    const at = editing.at < 0 ? sources.length : editing.at;
    const item = normalizeBookSource(source, at);
    if (!/^https?:\/\//i.test(item.url)) {
      toast('書庫網址要用 http:// 或 https:// 開頭', { bad: true });
      return;
    }
    if (sources.some((other, index) => index !== at && other.id === item.id)) {
      toast(`代號「${item.id}」已經有別的書庫在用`, { bad: true });
      return;
    }
    if (!(await okToSave(editing.changed('url'), test.result))) return;
    await run('source', '沒有儲存成功', async () => {
      const next = [...sources];
      next[at] = item;
      await save({ Sources: next });
      editing.done();
      toast(`已經儲存「${item.name}」`);
      checkSource(item);
      await refreshConfig();
    });
  };

  const removeSource = async (item: BookSource) => {
    if (
      await confirmBox({
        title: `刪除「${item.name}」？`,
        text: '網址和登入資料會一起刪掉。之後要再用，得重新填一次。',
        yes: '刪除書庫',
        danger: true,
      })
    ) {
      await run(`del-${item.id}`, '沒有刪除', async () => {
        await save({ Sources: sources.filter(({ id }) => id !== item.id) });
        toast(`已經刪除「${item.name}」`);
        await refreshConfig();
      });
    }
  };

  const toggleSource = (item: BookSource) =>
    run(`on-${item.id}`, `「${item.name}」沒有改成功`, async () => {
      await save({
        Sources: sources.map((other) =>
          other.id === item.id ? { ...other, enabled: !item.enabled } : other
        ),
      });
      await refreshConfig();
    });

  const importLegado = () =>
    run('import', '沒有匯入', async () => {
      const { subscription } = await sendJson<{
        subscription?: { sourceCount?: number };
      }>('/api/admin/legado-subscriptions/import', legado);
      setLegado({ name: '', url: '' });
      toast(`匯入了 ${subscription?.sourceCount || 0} 個來源`);
      await refreshConfig();
    });

  const refreshLegado = async (id: string) => {
    await run(`legado-${id}`, '沒有更新', async () => {
      const { subscription } = await sendJson<{
        subscription?: { sourceCount?: number };
      }>(`/api/admin/legado-subscriptions/${encodeURIComponent(id)}/refresh`);
      toast(`更新好了，共 ${subscription?.sourceCount || 0} 個來源`);
    });
    // 失敗也重讀：連不上的原因會記在這個訂閱上
    await refreshConfig();
  };

  const removeLegado = async (item: (typeof subscriptions)[number]) => {
    if (
      await confirmBox({
        title: `刪除「${item.name}」？`,
        text: `裡面的 ${
          item.sourceCount || 0
        } 個來源會一起刪掉。之後要再用，得重新匯入。`,
        yes: '刪除訂閱',
        danger: true,
      })
    ) {
      await run(`legado-${item.id}`, '沒有刪除', async () => {
        await sendJson(
          `/api/admin/legado-subscriptions/${encodeURIComponent(item.id)}`,
          undefined,
          'DELETE'
        );
        toast(`已經刪除「${item.name}」`);
        await refreshConfig();
      });
    }
  };

  const toggleLegado = (item: (typeof subscriptions)[number]) =>
    run(`on-${item.id}`, `「${item.name}」沒有改成功`, async () => {
      await save({
        LegadoSubscriptions: subscriptions.map((other) =>
          other.id === item.id
            ? { ...other, enabled: other.enabled === false }
            : other
        ),
      });
      await refreshConfig();
    });

  const broken = sources.filter(({ id }) => results[id]?.ok === false);

  return (
    <>
      <AdminHead sub='書從哪些書庫來'>
        <Btn icon={Plus} onClick={addSource}>
          新增書庫
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        <List>
          <Sw
            name='開放電子書'
            sub='關掉後，全站都看不到電子書'
            checked={draft.enabled}
            onChange={(enabled) =>
              enabled ? setAgreeing(true) : set({ enabled })
            }
          />
        </List>
        <h3 className='ui-lt'>書庫</h3>
        {sources.length ? (
          <>
            <p className='ui-dim'>
              <span className='ui-num'>{sources.length}</span> 個書庫，
              <span className='ui-num'>
                {sources.filter((item) => item.enabled).length}
              </span>{' '}
              個開放{'　'}
              <span className='ui-aa-nb'>開關撥了就生效</span>
            </p>
            <div className='ui-ab-tb'>
              <Tbl
                head={['名稱', '拿得到什麼', '登入', '開放', '']}
                rows={sources.map((item, index) => {
                  const result = results[item.id];
                  return {
                    id: item.id,
                    label: item.name,
                    cells: [
                      <>
                        {item.name}
                        <small className='ui-ab-u'>
                          {item.url.replace(/^https?:\/\//, '')}
                        </small>
                      </>,
                      result ? (
                        <Badge
                          kind={
                            !result.ok
                              ? 'bad'
                              : result.title === '目錄、搜尋'
                              ? 'ok'
                              : 'warn'
                          }
                          icon={
                            !result.ok
                              ? CircleAlert
                              : result.title === '目錄、搜尋'
                              ? CircleCheck
                              : AlertTriangle
                          }
                        >
                          {result.title}
                        </Badge>
                      ) : (
                        <span className='ui-dim'>檢查中</span>
                      ),
                      BOOK_LOGIN[item.authMode],
                      <RowSw
                        key='on'
                        label={`開放${item.name}`}
                        checked={item.enabled !== (busy === `on-${item.id}`)}
                        disabled={!!busy}
                        onChange={() => void toggleSource(item)}
                      />,
                      <>
                        <Btn sm onClick={() => editing.open(item, index)}>
                          編輯
                        </Btn>
                        <More
                          name={item.name}
                          items={[
                            {
                              icon: PlugZap,
                              label: '測試連線',
                              onClick: () => checkSource(item),
                            },
                            {
                              icon: Trash2,
                              label: '刪除…',
                              danger: true,
                              onClick: () => void removeSource(item),
                            },
                          ]}
                        />
                      </>,
                    ],
                  };
                })}
              />
            </div>
          </>
        ) : (
          <Empty
            icon={Library}
            title='還沒有書庫'
            acts={
              <Btn icon={Plus} onClick={addSource}>
                新增書庫
              </Btn>
            }
          >
            填一個 OPDS 書庫的網址，書就會出現在電子書裡。
          </Empty>
        )}
        {broken.map((item) => (
          <Note
            key={item.id}
            kind='bad'
            title={`「${item.name}」連不上`}
            acts={
              <>
                <Btn sm onClick={() => checkSource(item)}>
                  重新測試
                </Btn>
                <Btn
                  sm
                  onClick={() => editing.open(item, sources.indexOf(item))}
                >
                  改設定
                </Btn>
                <Detail>{results[item.id]?.sub}</Detail>
              </>
            }
          >
            可能是對方關機，或密碼、金鑰過期。先問管理的人，再按重新測試。
          </Note>
        ))}
        <Fold
          title='Legado 訂閱'
          sub={
            subscriptions.length ? (
              <>
                {'實驗中　已匯入 '}
                <span className='ui-num'>{subscriptions.length}</span> 個
              </>
            ) : (
              '實驗中　還沒有匯入'
            )
          }
        >
          <p className='ui-dim'>實驗中，只支援一部分寫法簡單的訂閱。</p>
          <div className='ui-ab-b' data-now>
            <div className='ui-ab-f ui-c2'>
              <Field
                label='訂閱網址'
                type='url'
                placeholder='https://example.com/books.json'
                value={legado.url}
                onChange={(event) =>
                  setLegado({ ...legado, url: event.target.value })
                }
              />
              <Field
                label='名稱（可不填）'
                placeholder='例如：朋友的書源'
                value={legado.name}
                onChange={(event) =>
                  setLegado({ ...legado, name: event.target.value })
                }
              />
            </div>
            <div>
              <Btn
                sm
                icon={Download}
                busy={busy === 'import'}
                disabled={!legado.url.trim() || !!busy}
                onClick={() => void importLegado()}
              >
                匯入訂閱
              </Btn>
            </div>
            {subscriptions.length > 0 && (
              <List>
                {subscriptions.map((item) => (
                  <Row
                    key={item.id}
                    name={item.name}
                    sub={
                      <>
                        <span className='ui-ab-u'>
                          {item.url.replace(/^https?:\/\//, '')}
                        </span>
                        {item.lastError ? (
                          <span className='ui-bad-t'>
                            上次更新時連不上，還在用舊的{' '}
                            <span className='ui-num'>
                              {item.sourceCount || 0}
                            </span>{' '}
                            個來源（{item.lastError}）
                          </span>
                        ) : (
                          <>
                            <span className='ui-num'>
                              {item.sourceCount || 0}
                            </span>{' '}
                            個來源
                            {item.lastSuccessAt && (
                              <>
                                {'　'}
                                {whenText(item.lastSuccessAt)} 更新
                              </>
                            )}
                          </>
                        )}
                      </>
                    }
                  >
                    <RowSw
                      label={`開放${item.name}`}
                      checked={
                        (item.enabled !== false) !== (busy === `on-${item.id}`)
                      }
                      disabled={!!busy}
                      onChange={() => void toggleLegado(item)}
                    />
                    <Btn
                      sm
                      busy={busy === `legado-${item.id}`}
                      disabled={!!busy}
                      aria-label={`更新${item.name}`}
                      onClick={() => void refreshLegado(item.id)}
                    >
                      更新
                    </Btn>
                    <Btn
                      sm
                      kind='dt'
                      disabled={!!busy}
                      aria-label={`刪除${item.name}`}
                      onClick={() => void removeLegado(item)}
                    >
                      刪除…
                    </Btn>
                  </Row>
                ))}
              </List>
            )}
          </div>
        </Fold>
        <Fold title='進階' sub='目錄更新時間'>
          <div className='ui-ab-f ui-c2 ui-aa-num'>
            <Unit
              label='書庫目錄多久重新抓一次'
              unit='分鐘'
              hint='最短 1 分鐘。越短越新，書庫的負擔也越大'
              min={1}
              value={draft.minutes}
              onChange={(minutes) => set({ minutes })}
            />
          </div>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </div>
      <Agree
        name='電子書'
        open={agreeing}
        onClose={() => setAgreeing(false)}
        onAgree={() => set({ enabled: true })}
      />
      {source && (
        <Sheet
          open
          onClose={editing.close}
          title={editing.at < 0 ? '新增書庫' : '編輯書庫'}
          foot={
            <Btn
              kind='p'
              busy={busy === 'source'}
              onClick={() => void saveSource()}
            >
              儲存
            </Btn>
          }
        >
          <div className='ui-ab-b'>
            <div className='ui-ab-f ui-c2'>
              <Field
                label='名稱'
                value={source.name}
                onChange={(event) => editing.set({ name: event.target.value })}
              />
              <Field
                label='代號'
                hint='英文和數字，不能和其他書庫一樣'
                value={source.id}
                onChange={(event) => editing.set({ id: event.target.value })}
              />
            </div>
            <div className='ui-ab-f'>
              <Field
                label='書庫網址'
                type='url'
                hint='書庫的 OPDS 目錄網址'
                placeholder='https://example.com/opds'
                value={source.url}
                onChange={(event) => editing.set({ url: event.target.value })}
              />
              <Pick
                label='怎麼登入'
                value={source.authMode || 'none'}
                options={[
                  { value: 'none', label: '不用登入' },
                  {
                    value: 'basic',
                    label: '帳號密碼',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Field
                          label='帳號'
                          autoComplete='off'
                          value={source.username}
                          onChange={(event) =>
                            editing.set({ username: event.target.value })
                          }
                        />
                        <Secret
                          label='密碼'
                          value={source.password || ''}
                          onChange={(password) => editing.set({ password })}
                        />
                      </div>
                    ),
                  },
                  {
                    value: 'header',
                    label: '自訂標頭',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Field
                          label='標頭名稱'
                          placeholder='X-Example-Key'
                          value={source.headerName}
                          onChange={(event) =>
                            editing.set({ headerName: event.target.value })
                          }
                        />
                        <Secret
                          label='標頭內容'
                          value={source.headerValue || ''}
                          onChange={(headerValue) =>
                            editing.set({ headerValue })
                          }
                        />
                      </div>
                    ),
                  },
                ]}
                onChange={(authMode) => editing.set({ authMode })}
              />
            </div>
            <TestRow
              result={
                test.result?.ok
                  ? { ...test.result, title: '已連上' }
                  : test.result
              }
              busy={test.busy}
              idleSub={source.url.trim() ? undefined : '填好網址再按'}
              disabled={!source.url.trim()}
              onTest={() =>
                void test.run(() =>
                  testBookSource(normalizeBookSource(source, 0))
                )
              }
            />
            <Fold title='進階' sub='語言、搜尋網址'>
              <div className='ui-ab-f ui-c2'>
                <Field
                  label='書的語言'
                  placeholder='zh'
                  value={source.language}
                  onChange={(event) =>
                    editing.set({ language: event.target.value })
                  }
                />
                <Field
                  label='搜尋網址'
                  hint='通常不用填，書庫沒說怎麼搜尋時才要。{searchTerms} 會換成搜尋的字'
                  placeholder='https://example.com/search?q={searchTerms}'
                  value={source.searchTemplate}
                  onChange={(event) =>
                    editing.set({ searchTemplate: event.target.value })
                  }
                />
              </div>
            </Fold>
          </div>
        </Sheet>
      )}
    </>
  );
};

const XiaoyaConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.XiaoyaConfig;
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    serverURL: saved?.ServerURL || '',
    login: saved?.Token || !saved?.Username ? 'token' : 'account',
    token: saved?.Token || '',
    username: saved?.Username || '',
    password: saved?.Password || '',
    original: saved?.DisableVideoPreview || false,
  });
  const { busy, run } = useTask();
  const login = {
    ServerURL: draft.serverURL,
    // 伺服器有金鑰就先用金鑰，選帳號密碼時要清掉
    Token: draft.login === 'token' ? draft.token : '',
    Username: draft.username,
    Password: draft.password,
  };
  const test = useTest(JSON.stringify(login), '連不上', HOST_HINT);

  const handleTest = () =>
    test.run(async () => {
      await sendJson('/api/admin/xiaoya', { action: 'test', ...login });
      return { title: '已連上', sub: '讀得到資料夾，可以開放了' };
    });

  const handleSave = async () => {
    if (draft.enabled && !draft.serverURL.trim()) {
      toast('要開放小雅，先填它的網址', { bad: true });
      return;
    }
    if (
      !(await okToSave(changed('serverURL') && !!draft.serverURL, test.result))
    ) {
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/xiaoya', {
        action: 'save',
        Enabled: draft.enabled,
        ...login,
        DisableVideoPreview: draft.original,
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  return (
    <>
      <AdminHead
        sub={
          !saved?.ServerURL
            ? '還沒設定'
            : saved.Enabled
            ? '在私人影庫裡看小雅的影片'
            : '設定好了，還沒開放'
        }
      />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '一台已經架好的小雅。',
                '它的網址，還有金鑰或帳號密碼。',
              ]}
            </Steps>
            <h3 className='ui-lt'>海報從哪裡來</h3>
            <p className='ui-dim'>
              資料夾名稱裡有 TMDB 編號，例如「夜航燈塔 (2026)
              {' {tmdb-000000}'}」，就會自動對到海報和簡介。資料夾裡有 NFO
              檔和圖片時，直接用裡面的。
            </p>
          </>
        }
      >
        <p>
          小雅是別人整理好的影片目錄。接上後，私人影庫會多一個「小雅」，點開哪個資料夾才讀哪個，不用先掃描。
        </p>
        <ol className='ui-ab-st'>
          <li>
            <h3>填小雅的網址</h3>
            <Field
              aria-label='小雅的網址'
              type='url'
              hint='你架的小雅 Alist 網址，連接埠也要寫'
              placeholder='https://xiaoya.example.com'
              value={draft.serverURL}
              onChange={(event) => set({ serverURL: event.target.value })}
            />
          </li>
          <li>
            <h3>選登入方式</h3>
            <Pick
              label='小雅怎麼登入'
              hideLabel
              value={draft.login}
              options={[
                {
                  value: 'token',
                  label: '金鑰（建議）',
                  body: (
                    <Secret
                      label='金鑰'
                      hint='在小雅的 Alist 後台「設定」裡複製'
                      value={draft.token}
                      onChange={(token) => set({ token })}
                    />
                  ),
                },
                {
                  value: 'account',
                  label: '帳號密碼',
                  body: (
                    <div className='ui-ab-f ui-c2'>
                      <Field
                        label='帳號'
                        autoComplete='off'
                        placeholder='還沒填'
                        value={draft.username}
                        onChange={(event) =>
                          set({ username: event.target.value })
                        }
                      />
                      <Secret
                        label='密碼'
                        hint='沒設密碼就留空'
                        value={draft.password}
                        onChange={(password) => set({ password })}
                      />
                    </div>
                  ),
                },
              ]}
              onChange={(value) => set({ login: value })}
            />
          </li>
          <li>
            <h3>測試看看</h3>
            <TestRow
              result={test.result}
              busy={test.busy}
              idleSub={draft.serverURL ? undefined : '填好網址再按'}
              disabled={!draft.serverURL}
              onTest={() => void handleTest()}
            />
          </li>
        </ol>
        <List>
          <Sw
            name='開放小雅'
            sub='測試連得上，再打開'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        <Fold title='進階' sub='畫質'>
          <List>
            <Sw
              name='直接播原始檔'
              sub='不用小雅的預覽畫質。畫質最好，也最吃網路'
              checked={draft.original}
              onChange={(original) => set({ original })}
            />
          </List>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// Telegram Bot 配置组件
const TelegramConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.TelegramConfig;
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: Boolean(saved?.enabled),
    botToken: saved?.botToken || '',
    botUsername: saved?.botUsername || '',
    webhookSecret: saved?.webhookSecret || '',
    apiProxy: saved?.apiProxy || '',
    apiBaseUrl: saved?.apiBaseUrl || '',
    loginEnabled: saved?.loginEnabled !== false,
    bindingEnabled: saved?.bindingEnabled !== false,
    registrationEnabled: saved?.registrationEnabled === true,
    notificationsEnabled: saved?.notificationsEnabled !== false,
    defaultNotifications: saved?.defaultNotifications !== false,
  });
  const { busy, run } = useTask();
  const [chatId, setChatId] = useState('');
  const { enabled, botToken, botUsername, webhookSecret } = draft;
  const { apiProxy, apiBaseUrl } = draft;
  const next = { ...draft, botUsername: botUsername.trim().replace(/^@/, '') };
  const origin = window.location.origin;
  const webhook = `${origin}/api/telegram/webhook/`;
  const hook = useTest(
    JSON.stringify([botToken, webhookSecret, apiProxy, apiBaseUrl]),
    '沒有設定成功'
  );
  const test = useTest(
    JSON.stringify([chatId, botToken, apiProxy, apiBaseUrl]),
    '沒有傳出去',
    '先檢查金鑰和 Chat ID。對方要先傳過訊息給機器人，它才傳得過去'
  );

  const handleSave = async () => {
    if (enabled && (!botToken.trim() || !next.botUsername)) {
      toast('要開放 Telegram，先填機器人的帳號和金鑰', { bad: true });
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/telegram', { action: 'save', config: next });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const handleSetWebhook = () =>
    hook.run(async () => {
      if (!enabled) throw new Error('先打開「開放 Telegram」再按');
      if (!botToken.trim() || !next.botUsername || !webhookSecret.trim()) {
        throw new Error('先填好下面的帳號、金鑰和接收暗號再按');
      }
      return sendJson('/api/admin/telegram', {
        action: 'set_webhook',
        config: next,
        webhookUrl: `${webhook}${webhookSecret}`,
        origin,
      }).then(
        () => ({ title: '設定好了' }),
        (error) => {
          const { status, body, statusText } = error.data?.telegram ?? {};
          return {
            ok: false,
            title: '沒有設定成功',
            sub: '先檢查金鑰對不對。Telegram 只收 https 開頭的網址；主機連不到 Telegram 的話，要填「進階」裡的代理伺服器',
            raw: status
              ? `${error.message}（Telegram 回應 ${status}：${
                  body || statusText || '沒有說明'
                }）`
              : error.message,
          };
        }
      );
    });

  const handleTest = () =>
    test.run(async () => {
      await sendJson('/api/admin/telegram', {
        action: 'test',
        config: next,
        testChatId: chatId.trim(),
      });
      return { title: '傳出去了', sub: '到 Telegram 看看有沒有收到' };
    });

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(`${webhook}${webhookSecret}`);
      toast('已經複製');
    } catch {
      toast('沒有複製成功，瀏覽器不讓這個網站複製', { bad: true });
    }
  };

  const hookButton = (
    <Btn sm busy={hook.busy} onClick={() => void handleSetWebhook()}>
      一鍵設定
    </Btn>
  );

  return (
    <>
      <AdminHead sub='用 Telegram 登入、收通知' />
      <Cols
        side={
          <>
            <List title='使用者可以做什麼'>
              <Sw
                name='可以綁定帳號'
                checked={draft.bindingEnabled}
                onChange={(bindingEnabled) => set({ bindingEnabled })}
              />
              <Sw
                name='可以用 Telegram 登入'
                checked={draft.loginEnabled}
                onChange={(loginEnabled) => set({ loginEnabled })}
              />
              <Sw
                name='可以用 Telegram 註冊'
                sub='傳「/register 帳號 密碼」給機器人就能註冊'
                checked={draft.registrationEnabled}
                onChange={(registrationEnabled) => set({ registrationEnabled })}
              />
              <Sw
                name='傳送通知'
                checked={draft.notificationsEnabled}
                onChange={(notificationsEnabled) =>
                  set({ notificationsEnabled })
                }
              />
              <Sw
                name='新綁定的人預設收通知'
                checked={draft.defaultNotifications}
                onChange={(defaultNotifications) =>
                  set({ defaultNotifications })
                }
              />
            </List>
            <Fold title='進階' sub='主機連不到 Telegram 時才需要'>
              <div className='ui-ab-f'>
                <Field
                  label='代理伺服器'
                  hint='主機連不到 Telegram 時用。架在 Cloudflare 上時沒有作用'
                  placeholder='http://proxy.example.com:7890'
                  value={apiProxy}
                  onChange={(event) => set({ apiProxy: event.target.value })}
                />
                <Field
                  label='改用別的 API 網址'
                  type='url'
                  hint='不填就用 Telegram 官方的'
                  placeholder='https://telegram-api.example.com'
                  value={apiBaseUrl}
                  onChange={(event) => set({ apiBaseUrl: event.target.value })}
                />
              </div>
            </Fold>
            <Steps title='要準備什麼'>
              {[
                '在 Telegram 找 BotFather，傳 /newbot。',
                '把它給你的帳號和金鑰貼過來。',
                '填一個接收暗號，按「一鍵設定」。',
              ]}
            </Steps>
          </>
        }
      >
        <List>
          <Sw
            name='開放 Telegram'
            sub='打開後，登入頁和帳號頁會多出 Telegram'
            checked={enabled}
            onChange={(value) => set({ enabled: value })}
          />
        </List>
        {!hook.result ? (
          <Note
            kind='warn'
            title='第一次用，要按一次「一鍵設定」'
            acts={hookButton}
          >
            告訴 Telegram
            把訊息送到這個網站。先填好下面三格再按。之後換了網址、金鑰或暗號，要再按一次。
          </Note>
        ) : (
          <Note
            kind={hook.result.ok ? 'ok' : 'bad'}
            title={hook.result.title}
            acts={
              !hook.result.ok && (
                <>
                  {hookButton}
                  {hook.result.raw && <Detail>{hook.result.raw}</Detail>}
                </>
              )
            }
          >
            {hook.result.ok
              ? `Telegram 會把訊息送到這個網站。${
                  changes ? '記得按「儲存」，不然收不到。' : ''
                }`
              : hook.result.sub}
          </Note>
        )}
        <h3 className='ui-lt'>機器人</h3>
        <div className='ui-ab-f ui-c2'>
          <Field
            label='帳號'
            hint='不用加 @'
            placeholder='example_bot'
            value={botUsername}
            onChange={(event) => set({ botUsername: event.target.value })}
          />
          <Secret
            label='金鑰（Bot Token）'
            hint='在 Telegram 找 BotFather 拿'
            value={botToken}
            onChange={(value) => set({ botToken: value })}
          />
          <Secret
            label='接收暗號（Webhook Secret）'
            hint='自己打一長串亂碼，別人才不能冒充'
            value={webhookSecret}
            onChange={(value) => set({ webhookSecret: value })}
          />
        </div>
        <div className='ui-ab-cp'>
          <span>
            <b>接收網址</b>
            <small>{webhookSecret ? `${webhook}暗號` : '填好暗號才有'}</small>
          </span>
          <Btn
            sm
            icon={Copy}
            disabled={!webhookSecret}
            onClick={() => void copyWebhook()}
          >
            複製
          </Btn>
        </div>
        <h3 className='ui-lt'>傳一則試試看</h3>
        <Field
          label='傳給誰（Chat ID）'
          hint='個人或群組的編號'
          placeholder='000000000'
          value={chatId}
          onChange={(event) => setChatId(event.target.value)}
        />
        <TestRow
          label='傳測試訊息'
          idle='還沒傳過'
          idleSub={
            botToken && chatId.trim() ? undefined : '填好金鑰和 Chat ID 再傳'
          }
          result={test.result}
          busy={test.busy}
          disabled={!botToken || !chatId.trim()}
          onTest={() => void handleTest()}
        />
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// 邮件配置组件
const EmailConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.EmailConfig;
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: saved?.enabled || false,
    provider: saved?.provider || 'smtp',
    host: saved?.smtp?.host || '',
    port: String(saved?.smtp?.port || 587),
    secure: saved?.smtp?.secure || false,
    user: saved?.smtp?.user || '',
    password: saved?.smtp?.password || '',
    from: saved?.smtp?.from || '',
    apiKey: saved?.resend?.apiKey || '',
    resendFrom: saved?.resend?.from || '',
  });
  const { busy, run } = useTask();
  const [testEmail, setTestEmail] = useState('');

  const buildConfig = (value: typeof draft): AdminConfig['EmailConfig'] => ({
    enabled: value.enabled,
    provider: value.provider,
    smtp:
      value.provider === 'smtp'
        ? {
            host: value.host.trim(),
            port: parseInt(value.port),
            secure: value.secure,
            user: value.user.trim(),
            password: value.password,
            from: value.from.trim(),
          }
        : undefined,
    resend:
      value.provider === 'resend'
        ? { apiKey: value.apiKey.trim(), from: value.resendFrom.trim() }
        : undefined,
  });
  // 有沒有開放不影響寄得出去寄不出去
  const testBody = (value: typeof draft) => ({
    action: 'test',
    config: { ...buildConfig(value), enabled: true },
    testEmail,
  });
  const test = useTest(
    JSON.stringify(testBody(draft)),
    '寄不出去',
    draft.provider === 'smtp'
      ? '先檢查主機、連接埠、帳號和密碼'
      : '先檢查 API 金鑰和寄件人'
  );
  const filled =
    draft.provider === 'smtp'
      ? draft.host && parseInt(draft.port) && draft.user && draft.from
      : draft.apiKey && draft.resendFrom;

  const sendTest = (value: typeof draft) => {
    const body = testBody(value);
    return test.run(async () => {
      await sendJson('/api/admin/email', body);
      return { title: '寄出去了', sub: '去收信看看，沒看到就找垃圾信' };
    }, JSON.stringify(body));
  };

  const handleSave = async () => {
    if (draft.enabled && !filled) {
      toast(
        draft.provider === 'smtp'
          ? '要開放郵件通知，先填主機、連接埠、帳號和寄件人'
          : '要開放郵件通知，先填 API 金鑰和寄件人',
        { bad: true }
      );
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/email', {
        action: 'save',
        config: buildConfig(draft),
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  return (
    <>
      <AdminHead
        sub={
          saved?.enabled
            ? '收藏的片更新時，寄信通知使用者'
            : saved?.smtp?.host || saved?.resend?.apiKey
            ? '現在關著，家人收不到更新通知'
            : '還沒設定，家人收不到更新通知'
        }
      />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '一個能用來寄信的信箱，或 Resend 帳號。',
                '打開「開放郵件通知」，填好寄信的資料。',
                '寄一封測試信，收到了再儲存。',
              ]}
            </Steps>
            <h3 className='ui-lt'>什麼時候會寄</h3>
            <p className='ui-dim'>
              使用者收藏的片有新的一集時。要不要收，每個人在自己的設定裡決定。
            </p>
            <List title='相關'>
              <Li icon={Mail} name='使用者看到的設定' href='/settings/mail' />
            </List>
          </>
        }
      >
        <List>
          <Sw
            name='開放郵件通知'
            sub='打開後，使用者可以在設定裡填信箱'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        <Pick
          label='從哪裡寄'
          value={draft.provider}
          options={[
            {
              value: 'smtp',
              label: '自己的信箱（SMTP）',
              body: (
                <>
                  <div className='ui-ab-f ui-c2'>
                    <Field
                      label='主機'
                      placeholder='smtp.example.com'
                      value={draft.host}
                      onChange={(event) => set({ host: event.target.value })}
                    />
                    <Field
                      label='連接埠'
                      type='number'
                      hint='多半是 465 或 587'
                      placeholder='587'
                      value={draft.port}
                      onChange={(event) => set({ port: event.target.value })}
                    />
                    <Field
                      label='帳號'
                      autoComplete='off'
                      placeholder='通常就是信箱'
                      value={draft.user}
                      onChange={(event) => set({ user: event.target.value })}
                    />
                    <Secret
                      label='密碼'
                      hint='很多信箱要另外申請「應用程式密碼」'
                      value={draft.password}
                      onChange={(password) => set({ password })}
                    />
                    <Field
                      label='寄件人'
                      type='email'
                      placeholder='noreply@example.com'
                      value={draft.from}
                      onChange={(event) => set({ from: event.target.value })}
                    />
                  </div>
                  <List>
                    <Sw
                      name='加密連線（SSL/TLS）'
                      sub='連接埠是 465 時要打開'
                      checked={draft.secure}
                      onChange={(secure) => set({ secure })}
                    />
                  </List>
                </>
              ),
            },
            {
              value: 'resend',
              label: 'Resend',
              body: (
                <div className='ui-ab-f ui-c2'>
                  <Secret
                    label='API 金鑰'
                    hint={
                      <>
                        在 Resend 的「
                        <a
                          className='ui-ab-l'
                          href='https://resend.com/api-keys'
                          target='_blank'
                          rel='noopener noreferrer'
                        >
                          API Keys
                        </a>
                        」建立
                      </>
                    }
                    value={draft.apiKey}
                    onChange={(apiKey) => set({ apiKey })}
                  />
                  <Field
                    label='寄件人'
                    type='email'
                    hint='要先在 Resend 驗證這個網域'
                    placeholder='noreply@example.com'
                    value={draft.resendFrom}
                    onChange={(event) =>
                      set({ resendFrom: event.target.value })
                    }
                  />
                </div>
              ),
            },
          ]}
          onChange={(provider) => set({ provider })}
        />
        <h3 className='ui-lt'>寄一封試試看</h3>
        <Field
          label='寄到哪個信箱'
          type='email'
          placeholder='demo@example.com'
          value={testEmail}
          onChange={(event) => setTestEmail(event.target.value)}
        />
        <TestRow
          label='寄測試信'
          icon={Mail}
          idle='還沒寄過'
          idleSub={filled && testEmail ? undefined : '上面填好再寄'}
          result={test.result}
          busy={test.busy}
          disabled={!filled || !testEmail}
          onTest={() => void sendTest(draft)}
        />
        {test.result?.ok === false &&
          draft.provider === 'smtp' &&
          parseInt(draft.port) === 465 &&
          !draft.secure && (
            <Note
              kind='warn'
              title='連接埠 465 要打開「加密連線」'
              acts={
                <Btn
                  sm
                  onClick={() => {
                    set({ secure: true });
                    void sendTest({ ...draft, secure: true });
                  }}
                >
                  打開並重寄
                </Btn>
              }
            >
              現在是關的，所以主機沒有回應。打開後再寄一次。
            </Note>
          )}
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// 求片列表组件
const MovieRequestsComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const site = config?.SiteConfig;
  const cooldown = site?.MovieRequestCooldown ?? 3600;
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: site?.EnableMovieRequest ?? true,
    minutes: String(cooldown / 60),
  });
  const { busy, run } = useTask();
  const [requests, setRequests] = useState<MovieRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<MovieRequest['status']>('pending');

  const loadRequests = async () => {
    try {
      const response = await fetch('/api/movie-requests');
      if (!response.ok) throw new Error();
      setRequests((await response.json()).requests || []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    void loadRequests();
  }, []);

  const mark = (item: MovieRequest, status: MovieRequest['status']) =>
    run(item.id, '沒有改成功', async () => {
      await sendJson(`/api/movie-requests/${item.id}`, { status }, 'PATCH');
      await loadRequests();
      if (status === 'fulfilled') {
        toast(`「${item.title}」標記好了，會通知求片的人`, {
          act: '復原',
          onAct: () => void mark(item, 'pending'),
        });
      } else {
        toast(`「${item.title}」放回等你處理`);
      }
    });

  const remove = async (item: MovieRequest) => {
    const yes = await confirmBox({
      title: `刪除「${item.title}」的求片？`,
      text:
        item.status === 'pending'
          ? `${item.requestCount} 個人在等這一部，刪除後他們的清單裡也會不見。片子已經有了的話，改按「標記已上架」。`
          : '求過的人，清單裡也會不見。影片本身不會動。',
      yes: '刪除求片',
      no: '先不要',
      danger: true,
    });
    if (!yes) return;
    await run(item.id, '沒有刪除成功', async () => {
      await sendJson(
        `/api/movie-requests/${item.id}`,
        undefined,
        'DELETE'
      );
      await loadRequests();
      toast('已經刪除求片');
    });
  };

  const handleSave = async () => {
    const minutes = Number(draft.minutes);
    if (!draft.minutes || minutes < 0) {
      toast('隔多久要填 0 以上的數字', { bad: true });
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      if (!config) return;
      await sendJson('/api/admin/config', {
        ...config,
        SiteConfig: {
          ...config.SiteConfig,
          EnableMovieRequest: draft.enabled,
          MovieRequestCooldown: Math.round(minutes * 60),
        },
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const of = (status: MovieRequest['status']) =>
    (requests ?? []).filter((item) => item.status === status);
  const pending = of('pending');
  const list = of(filter);

  return (
    <>
      <AdminHead
        sub={
          !requests
            ? '使用者想看、站上還沒有的片'
            : pending.length
            ? `有 ${pending.length} 部等你處理`
            : '都處理完了'
        }
      />
      <div className='ui-ab-b'>
        <List>
          <Sw
            name='開放求片'
            sub='關掉後不能再求片，求過的還看得到'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        {failed && !requests ? (
          <Empty
            icon={WifiOff}
            title='讀不到求片清單'
            acts={<Btn onClick={() => void loadRequests()}>再試一次</Btn>}
          >
            可能是網路斷了，或網站正在重新啟動。
          </Empty>
        ) : !requests ? (
          <RowsSkel count={4} />
        ) : !requests.length ? (
          <Empty
            icon={MessageSquarePlus}
            title='沒有人在等片'
            acts={<Btn href='/movie-request'>看求片頁長什麼樣子</Btn>}
          >
            使用者求的片會出現在這裡。
          </Empty>
        ) : (
          <>
            <Tabs
              label='求片的狀態'
              value={filter}
              onChange={setFilter}
              items={[
                {
                  value: 'pending',
                  label: (
                    <>
                      等你處理<span className='ui-num'>{pending.length}</span>
                    </>
                  ),
                },
                {
                  value: 'fulfilled',
                  label: (
                    <>
                      已上架
                      <span className='ui-num'>{of('fulfilled').length}</span>
                    </>
                  ),
                },
              ]}
            />
            {!list.length ? (
              <Empty
                icon={MessageSquarePlus}
                title={
                  filter === 'pending' ? '都處理完了' : '還沒有標記已上架的片'
                }
              >
                {filter === 'pending'
                  ? '有人再求片時，會出現在這裡。'
                  : '在「等你處理」按「標記已上架」，就會移到這裡。'}
              </Empty>
            ) : (
              <Tbl
                head={['片名', '想看的人', '誰求的', '什麼時候', '']}
                rows={list.map((item) => ({
                  id: item.id,
                  label: item.title,
                  cells: [
                    <span key='title' className='ui-ab-po'>
                      <Pic src={item.poster} kind='p' alt='' />
                      <span>
                        {item.title}
                        <small>
                          {[
                            item.year && (
                              <span key='year' className='ui-num'>
                                {item.year}
                              </span>
                            ),
                            item.mediaType === 'movie' ? '電影' : '劇集',
                            item.season && `第 ${item.season} 季`,
                          ]
                            .filter(Boolean)
                            .map((part, index) => (
                              <Fragment key={index}>
                                {index > 0 && '　'}
                                {part}
                              </Fragment>
                            ))}
                        </small>
                      </span>
                    </span>,
                    <span key='count' className='ui-num ui-hide-m'>
                      {item.requestCount} 人
                    </span>,
                    item.requestedBy.join('、'),
                    <span key='when' className='ui-num'>
                      {whenText(item.createdAt)}
                    </span>,
                    <>
                      {item.status === 'pending' && (
                        <Btn
                          sm
                          busy={busy === item.id}
                          disabled={!!busy}
                          aria-label={`把${item.title}標記已上架`}
                          onClick={() => void mark(item, 'fulfilled')}
                        >
                          標記已上架
                        </Btn>
                      )}
                      <Btn
                        sm
                        kind='dt'
                        disabled={!!busy}
                        aria-label={`刪除${item.title}的求片`}
                        onClick={() => void remove(item)}
                      >
                        刪除…
                      </Btn>
                    </>,
                  ],
                }))}
              />
            )}
          </>
        )}
        <Fold
          title='進階'
          sub={
            !cooldown
              ? '想求多少部都可以'
              : `每人每 ${
                  cooldown % 3600
                    ? `${Math.round(cooldown / 6) / 10} 分鐘`
                    : `${cooldown / 3600} 小時`
                }可以求一部`
          }
        >
          <div className='ui-ab-f ui-c2'>
            <Unit
              label='同一個人隔多久才能再求一部'
              unit='分鐘'
              hint='填 0 就不限制'
              min={0}
              value={draft.minutes}
              onChange={(minutes) => set({ minutes })}
            />
          </div>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </div>
    </>
  );
};

interface AICreds {
  url: string;
  model: string;
  key: string;
}

/** 一組模型：網址、名稱、金鑰 */
const AIModelFields = ({
  name = '',
  hint,
  url,
  model,
  value,
  onChange,
}: {
  name?: string;
  hint: string;
  /** 還沒填時，框裡的示範 */
  url: string;
  model: string;
  value: AICreds;
  onChange: (value: AICreds) => void;
}) => (
  <div className='ui-ab-f ui-c2'>
    <Field
      label='服務網址'
      type='url'
      hint={hint}
      placeholder={url}
      value={value.url}
      onChange={(event) => onChange({ ...value, url: event.target.value })}
    />
    <Field
      label='模型名稱'
      spellCheck={false}
      placeholder={model}
      value={value.model}
      onChange={(event) => onChange({ ...value, model: event.target.value })}
    />
    <Secret
      label={`${name}API 金鑰`}
      value={value.key}
      onChange={(key) => onChange({ ...value, key })}
    />
  </div>
);

// AI配置组件
const AIConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const ai = config?.AIConfig;
  const saved = {
    enabled: ai?.Enabled || false,
    mode: ai?.EnableNewMode ?? true ? 'agent' : 'classic',
    protocol: ai?.NewProtocol || 'openai-completions',
    openai: {
      url: ai?.OpenAIBaseURL || '',
      model: ai?.OpenAIModel || '',
      key: ai?.OpenAIApiKey || '',
    },
    claude: {
      url: ai?.ClaudeBaseURL || '',
      model: ai?.ClaudeModel || '',
      key: ai?.ClaudeApiKey || '',
    },
    custom: {
      url: ai?.CustomBaseURL || '',
      model: ai?.CustomModel || '',
      key: ai?.CustomApiKey || '',
    },
    decisionModel: ai?.DecisionCustomModel || '',
    webSearch: ai?.EnableWebSearch || false,
    provider: ai ? getWebSearchProvider(ai) : ('parallel' as const),
    tavily: ai?.TavilyApiKey || '',
    serper: ai?.SerperApiKey || '',
    serpapi: ai?.SerpApiKey || '',
    maxContext: String(ai?.MaxContext ?? 131072),
    compress: String(ai?.CompressThreshold ?? 90),
    menuEntry: ai?.EnableHomepageEntry !== false,
    cardEntry: ai?.EnableVideoCardEntry !== false,
    playEntry: ai?.EnablePlayPageEntry !== false,
    comments: ai?.EnableAIComments || false,
    commentsLookup: ai?.EnableAICommentsToolMode || false,
    temperature: ai?.Temperature ?? null,
    maxTokens: String(ai?.MaxTokens ?? ''),
    prompt: ai?.SystemPrompt || '',
    streaming: ai?.EnableStreaming !== false,
    hello: ai?.DefaultMessageNoVideo || '',
    helloVideo: ai?.DefaultMessageWithVideo || '',
  };
  const { draft, set, changes, reset, settle } = useDraft(saved);
  const { busy, run } = useTask();

  const group =
    draft.mode === 'classic'
      ? 'custom'
      : draft.protocol === 'claude'
      ? 'claude'
      : 'openai';
  const creds = draft[group];
  // 和伺服器一樣：OpenAI 沒填的格子用「先查好再回答」那一組，Claude 沒填網址就用官方的
  const borrow = group === 'openai';
  const used: AICreds = {
    key: creds.key || (borrow ? draft.custom.key : ''),
    url:
      creds.url ||
      (borrow ? draft.custom.url : '') ||
      (group === 'claude' ? 'https://api.anthropic.com' : ''),
    model: creds.model || (borrow ? draft.custom.model : ''),
  };
  const ready = !!used.key.trim() && !!used.url.trim() && !!used.model.trim();
  const testBody = {
    Protocol:
      draft.mode === 'classic' ? 'openai-completions' : draft.protocol,
    ApiKey: used.key,
    BaseURL: used.url,
    Model: used.model,
  };
  const test = useTest(JSON.stringify(testBody));

  const handleTest = () =>
    test.run(async () => {
      await sendJson('/api/admin/ai/test', testBody);
      return { title: '已連上', sub: '模型有回答' };
    });

  const handleSave = async () => {
    if (draft.enabled && !ready) {
      toast('要開放 AI 問片，先填服務網址、模型名稱和金鑰', { bad: true });
      return;
    }
    const maxContext = Number(draft.maxContext);
    const compress = Number(draft.compress);
    if (!(maxContext > 0) || !draft.compress || compress < 0 || compress > 100) {
      toast('「進階」裡，一次最多記住多少要大於 0，記到幾成要填 0 到 100', {
        bad: true,
      });
      return;
    }
    if (!(await okToSave(creds.url !== saved[group].url, test.result))) return;
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/ai', {
        Enabled: draft.enabled,
        Provider: 'custom',
        CustomApiKey: draft.custom.key,
        CustomBaseURL: draft.custom.url,
        CustomModel: draft.custom.model,
        EnableDecisionModel: true,
        DecisionProvider: 'custom',
        DecisionCustomModel: draft.decisionModel,
        EnableWebSearch: draft.webSearch,
        WebSearchProvider: draft.provider,
        TavilyApiKey: draft.tavily,
        SerperApiKey: draft.serper,
        SerpApiKey: draft.serpapi,
        EnableNewMode: draft.mode === 'agent',
        NewProtocol: draft.protocol,
        MaxContext: maxContext,
        CompressThreshold: compress,
        OpenAIApiKey: draft.openai.key,
        OpenAIBaseURL: draft.openai.url,
        OpenAIModel: draft.openai.model,
        ClaudeApiKey: draft.claude.key,
        ClaudeBaseURL: draft.claude.url,
        ClaudeModel: draft.claude.model,
        EnableHomepageEntry: draft.menuEntry,
        EnableVideoCardEntry: draft.cardEntry,
        EnablePlayPageEntry: draft.playEntry,
        EnableAIComments: draft.comments,
        EnableAICommentsToolMode: draft.commentsLookup,
        Temperature: draft.temperature ?? undefined,
        MaxTokens: draft.maxTokens ? Number(draft.maxTokens) : undefined,
        SystemPrompt: draft.prompt,
        EnableStreaming: draft.streaming,
        DefaultMessageNoVideo: draft.hello,
        DefaultMessageWithVideo: draft.helloVideo,
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const openaiFields = (
    <>
      <AIModelFields
        hint='官方的填 https://api.openai.com/v1'
        url='https://api.example.com/v1'
        model='gpt-4o-mini'
        value={draft.openai}
        onChange={(openai) => set({ openai })}
      />
      {draft.custom.key &&
        !(draft.openai.key && draft.openai.url && draft.openai.model) && (
          <p className='ui-dim'>
            沒填的格子，會用「先查好再回答」填的那一組。
          </p>
        )}
    </>
  );
  const searchKey = (
    site: string,
    href: string,
    key: 'tavily' | 'serper' | 'serpapi'
  ) => (
    <Secret
      label='搜尋服務的金鑰'
      hint={
        <>
          到{' '}
          <a
            className='ui-ab-l'
            href={href}
            target='_blank'
            rel='noopener noreferrer'
          >
            {site} 官網
          </a>
          註冊後拿
        </>
      }
      value={draft[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );

  return (
    <>
      <AdminHead sub='用聊天找片、問劇情' />
      <Cols
        side={
          <>
            <List title='在哪裡看得到 AI 問片'>
              <Sw
                name='主選單'
                sub='手機在最下面的「更多」裡，電腦在左邊的「更多功能」裡。關掉就都不見'
                checked={draft.menuEntry}
                onChange={(menuEntry) => set({ menuEntry })}
              />
              <Sw
                name='海報的選單'
                sub='長按海報跳出來的那一項'
                checked={draft.cardEntry}
                onChange={(cardEntry) => set({ cardEntry })}
              />
              <Sw
                name='播放頁'
                sub='播放器旁邊的「AI 問片」'
                checked={draft.playEntry}
                onChange={(playEntry) => set({ playEntry })}
              />
            </List>
            <List title='短評'>
              <Sw
                name='AI 短評'
                sub='播放頁多一區 AI 寫的評論，和豆瓣評論分開'
                checked={draft.comments}
                onChange={(comments) => set({ comments })}
              />
              <Sw
                name='寫短評前先查資料'
                sub='比較像真的看過，也比較慢。模型要能自己查資料'
                checked={draft.commentsLookup}
                onChange={(commentsLookup) => set({ commentsLookup })}
              />
            </List>
            <h3 className='ui-lt'>少用的</h3>
            <Fold title='開場白' sub='打開 AI 問片時的第一句話'>
              <div className='ui-ab-f'>
                <Area
                  label='從主選單打開時'
                  placeholder='你好，今天想看什麼？'
                  value={draft.hello}
                  onChange={(event) => set({ hello: event.target.value })}
                />
                <Area
                  label='從某部片打開時'
                  hint='{title} 會換成片名'
                  placeholder='你好，想知道《{title}》的什麼？'
                  value={draft.helloVideo}
                  onChange={(event) => set({ helloVideo: event.target.value })}
                />
              </div>
            </Fold>
            <Fold title='進階' sub='語氣、長度、記憶'>
              <div className='ui-ab-f'>
                <List>
                  <Sw
                    name='邊想邊顯示'
                    sub='關掉就等整段想完才出現'
                    checked={draft.streaming}
                    onChange={(streaming) => set({ streaming })}
                  />
                </List>
                <Range
                  label='回答的自由度'
                  hint='左邊照實回答，右邊比較有創意。拉到最左就不設定'
                  min={-0.1}
                  max={2}
                  step={0.1}
                  value={draft.temperature ?? -0.1}
                  show={draft.temperature ?? '沒設定'}
                  onChange={(value) =>
                    set({ temperature: value < 0 ? null : value })
                  }
                />
                <Unit
                  label='一次最多回多長'
                  unit='token'
                  hint='不填就由模型決定'
                  min={1}
                  value={draft.maxTokens}
                  onChange={(maxTokens) => set({ maxTokens })}
                />
                <Area
                  label='給 AI 的交代'
                  placeholder='例如：用台灣用語，不要劇透'
                  value={draft.prompt}
                  onChange={(event) => set({ prompt: event.target.value })}
                />
                <Unit
                  label='一次最多記住多少'
                  unit='token'
                  hint='聊天內容的上限，最少 1024'
                  min={1024}
                  step={1024}
                  value={draft.maxContext}
                  onChange={(maxContext) => set({ maxContext })}
                />
                <Unit
                  label='記到幾成就整理成摘要'
                  unit='%'
                  hint='填 0 就不整理'
                  min={0}
                  max={100}
                  value={draft.compress}
                  onChange={(compress) => set({ compress })}
                />
              </div>
            </Fold>
          </>
        }
      >
        <List>
          <Sw
            name='開放 AI 問片'
            sub='關掉後，所有入口都看不到'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        <h3 className='ui-lt'>用哪個模型</h3>
        <Pick
          label='回答的方式'
          value={draft.mode}
          options={[
            {
              value: 'agent',
              label: '自己查資料',
              body: (
                <>
                  <p className='ui-dim'>
                    建議用這個。AI 自己決定要不要查豆瓣、TMDB 或上網。查 TMDB
                    要先在
                    <Link className='ui-ab-l' href='/admin?s=site'>
                      網站設定
                    </Link>
                    填金鑰。
                  </p>
                  <Pick
                    label='模型用哪種格式'
                    value={draft.protocol}
                    options={[
                      {
                        value: 'openai-completions',
                        label: 'OpenAI',
                        body: openaiFields,
                      },
                      {
                        value: 'openai-responses',
                        label: 'OpenAI 新版',
                        body: openaiFields,
                      },
                      {
                        value: 'claude',
                        label: 'Claude',
                        body: (
                          <AIModelFields
                            name='Claude '
                            hint='用官方的就不用填'
                            url='https://api.anthropic.com'
                            model='claude-sonnet-4-6'
                            value={draft.claude}
                            onChange={(claude) => set({ claude })}
                          />
                        ),
                      },
                    ]}
                    onChange={(protocol) => set({ protocol })}
                  />
                </>
              ),
            },
            {
              value: 'classic',
              label: '先查好再回答',
              body: (
                <>
                  <p className='ui-dim'>
                    舊的方式。先猜你要問什麼，查好資料再交給 AI。
                  </p>
                  <AIModelFields
                    hint='要是 OpenAI 格式的服務，網址多半以 /v1 結尾'
                    url='https://api.example.com/v1'
                    model='example-model'
                    value={draft.custom}
                    onChange={(custom) => set({ custom })}
                  />
                  <Field
                    label='判斷要查什麼的小模型（可不填）'
                    hint='共用上面的網址和金鑰。不填就看關鍵字判斷'
                    placeholder='選便宜的小模型就好'
                    value={draft.decisionModel}
                    onChange={(event) =>
                      set({ decisionModel: event.target.value })
                    }
                  />
                </>
              ),
            },
          ]}
          onChange={(mode) => set({ mode })}
        />
        <TestRow
          result={test.result}
          busy={test.busy}
          idleSub={
            ready ? '會請模型回一句話，用掉一點點額度' : '上面三格填好再按'
          }
          disabled={!ready}
          onTest={() => void handleTest()}
        />
        <List title='上網'>
          <Sw
            name='可以上網查'
            sub='問到新片或最近的消息時用'
            checked={draft.webSearch}
            onChange={(webSearch) => set({ webSearch })}
          />
        </List>
        {draft.webSearch && (
          <Pick
            label='用哪個搜尋服務'
            wrap
            value={draft.provider}
            options={[
              {
                value: 'parallel',
                label: 'Parallel',
                body: (
                  <p className='ui-dim'>
                    免費，不用金鑰。搜尋的字會傳給 Parallel。
                  </p>
                ),
              },
              {
                value: 'bing',
                label: 'Bing',
                body: <p className='ui-dim'>免費，不用金鑰。</p>,
              },
              {
                value: 'tavily',
                label: 'Tavily',
                body: searchKey('Tavily', 'https://tavily.com', 'tavily'),
              },
              {
                value: 'serper',
                label: 'Serper',
                body: searchKey('Serper', 'https://serper.dev', 'serper'),
              },
              {
                value: 'serpapi',
                label: 'SerpAPI',
                body: searchKey('SerpAPI', 'https://serpapi.com', 'serpapi'),
              },
            ]}
            onChange={(provider) => set({ provider })}
          />
        )}
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// 音乐配置组件
const MusicConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: config?.MusicConfig?.Enabled || false,
    baseUrl: config?.MusicConfig?.BaseUrl || '',
    token: config?.MusicConfig?.Token || '',
    proxyEnabled: config?.MusicConfig?.ProxyEnabled ?? true,
  });
  const { busy, run } = useTask();
  const test = useTest(JSON.stringify([draft.baseUrl, draft.token]));
  const [agreeing, setAgreeing] = useState(false);

  const handleTest = () =>
    test.run(async () => {
      const { boards } = await sendJson<{ boards: number }>(
        '/api/admin/music/test',
        { BaseUrl: draft.baseUrl, Token: draft.token }
      );
      return {
        title: '已連上',
        sub: (
          <>
            拿得到 <span className='ui-num'>{boards}</span> 個排行榜
          </>
        ),
      };
    });

  const handleSave = async () => {
    const baseUrl = draft.baseUrl.trim().replace(/\/$/, '');
    if (draft.enabled && !baseUrl) {
      toast('要開放音樂，先填伺服器網址', { bad: true });
      return;
    }
    if (!(await okToSave(changed('baseUrl') && !!baseUrl, test.result))) return;
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/music', {
        Enabled: draft.enabled,
        BaseUrl: baseUrl,
        Token: draft.token.trim(),
        ProxyEnabled: draft.proxyEnabled,
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  return (
    <>
      <AdminHead sub='歌曲、排行榜和歌詞從哪一台伺服器來' />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '架一台 lxserver，歌曲和歌詞都由它提供。',
                '把它的網址貼到「伺服器網址」。',
                '按「測試連線」，看到「已連上」就可以開放。',
              ]}
            </Steps>
            <List title='相關'>
              <Li
                icon={ExternalLink}
                name='lxserver 怎麼架'
                sub='開新分頁看說明'
                href='https://github.com/XCQ0607/lxserver'
                newTab
              />
              <Li
                icon={ScrollText}
                name='開放前的使用說明'
                sub='第一次打開時要先看完'
                onClick={() => setAgreeing(true)}
              />
              <Li icon={Music} name='看看音樂首頁' href='/music' />
            </List>
          </>
        }
      >
        <List>
          <Sw
            name='開放音樂'
            sub='關掉後，全站都看不到音樂'
            checked={draft.enabled}
            onChange={(enabled) =>
              enabled ? setAgreeing(true) : set({ enabled })
            }
          />
        </List>
        <div className='ui-ab-f ui-c2'>
          <Field
            label='伺服器網址'
            type='url'
            hint='你架的 lxserver 網址'
            placeholder='https://music.example.com'
            value={draft.baseUrl}
            onChange={(event) => set({ baseUrl: event.target.value })}
          />
          <Secret
            label='存取金鑰（可不填）'
            hint='沒設金鑰的伺服器留空就好'
            value={draft.token}
            onChange={(token) => set({ token })}
          />
        </div>
        <TestRow
          result={test.result}
          busy={test.busy}
          idleSub={draft.baseUrl.trim() ? undefined : '填好網址再按'}
          disabled={!draft.baseUrl.trim()}
          onTest={() => void handleTest()}
        />
        <List title='播放'>
          <Sw
            name='歌曲先經過這個網站再播'
            sub='開著比較穩，聽過的歌會留一份。關掉就每次重新找播放網址'
            checked={draft.proxyEnabled}
            onChange={(proxyEnabled) => set({ proxyEnabled })}
          />
        </List>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
      <Agree
        name='音樂'
        open={agreeing}
        onClose={() => setAgreeing(false)}
        onAgree={() => set({ enabled: true })}
      />
    </>
  );
};

// 直播源配置组件
const LiveSourceConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const openFirst = useSearchParams().get('do');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<LiveDataSource | null>(null);
  const [busy, setBusy] = useState('');
  const [hours, setHours] = useState<string | null>(null);
  useEffect(() => {
    if (openFirst !== 'new') return;
    setAdding(true);
    window.history.replaceState(null, '', '/admin?s=live');
  }, [openFirst]);

  const saved = useMemo(() => config?.LiveConfig || [], [config]);
  const idOf = (source: LiveDataSource) => source.key;
  const {
    rows: sources,
    call,
    flip,
  } = useAdminRows(saved, idOf, '/api/admin/live', refreshConfig);
  const { sorted, moved, move, reset } = useOrder(sources, idOf);
  const savedHours = config?.LiveRefreshIntervalHours || 12;
  const newHours =
    hours === null
      ? savedHours
      : Math.max(1, Math.round(Number(hours)) || savedHours);
  const channels = sources.reduce(
    (sum, source) => sum + (source.channelNumber || 0),
    0
  );

  const refreshChannels = async () => {
    setBusy('refresh');
    const data = await postAdmin(
      '/api/admin/live/refresh',
      {},
      '頻道沒有更新成功'
    );
    await refreshConfig();
    setBusy('');
    if (!data) return;
    // 伺服器只有 TVBox 那邊沒讀到時，才會在訊息裡提到它
    if (`${data.message}`.includes('TVBox')) {
      toast('頻道更新好了，但讀不到 TVBox 的直播來源', { bad: true });
    } else {
      toast('頻道更新好了');
    }
  };

  const syncTVBox = async () => {
    setBusy('tvbox');
    const data = await call({ action: 'sync-tvbox' }, '沒有讀取成功');
    setBusy('');
    if (data) toast(`讀到 ${data.count} 個直播來源`);
  };

  const saveAll = async () => {
    setBusy('save');
    let done = true;
    if (newHours !== savedHours) {
      // 這支會寫回整份設定，要排在存順序前面，不然新的順序會被蓋掉
      done = !!(await postAdmin('/api/admin/config', {
        ...config,
        LiveRefreshIntervalHours: newHours,
      }));
      if (done && !moved) await refreshConfig();
    }
    if (done && moved) {
      done = !!(await call({ action: 'sort', order: sorted.map(idOf) }));
    }
    if (done) {
      reset();
      setHours(null);
      toast('已經儲存');
    }
    setBusy('');
  };

  const saveSource = async (draft: LiveDataSource) => {
    const { key, name, url, ua, epg } = draft;
    const proxyMode = draft.proxyMode || 'full';
    const action = editing ? 'edit' : 'add';
    if (!(await call({ action, key, name, url, ua, epg }))) return false;
    if (
      proxyMode === (editing?.proxyMode || 'full') ||
      (await call({ action: 'set_proxy_mode', key, proxyMode }))
    ) {
      toast(editing ? '已經儲存' : '新增好了');
    }
    return true;
  };

  const remove = async (source: LiveDataSource) => {
    const count = source.channelNumber || 0;
    const sure = await confirmBox({
      title: `刪除「${source.name}」？`,
      text: `${
        count ? `裡面的 ${count} 個頻道會一起消失，` : ''
      }不能復原。只是暫時不用的話，停用就好。`,
      yes: '刪除這個來源',
      danger: true,
    });
    if (!sure) return;
    if (await call({ action: 'delete', key: source.key }, '沒有刪除成功')) {
      setEditing(null);
      toast(`已經刪除「${source.name}」`);
    }
  };

  const row = (source: LiveDataSource) => {
    const fixed = !!source.tvbox || source.from === 'config';
    const extra = [
      source.epg ? `節目單 ${source.epg.replace(/^https?:\/\//, '')}` : '沒有節目單',
      source.ua && '自訂 User-Agent',
    ]
      .filter(Boolean)
      .join('　');
    const mode = (
      <Sel
        label={`「${source.name}」的播放方式`}
        value={source.proxyMode || 'full'}
        options={LIVE_MODES}
        onChange={(proxyMode) =>
          flip(
            source.key,
            { proxyMode },
            { action: 'set_proxy_mode', key: source.key, proxyMode }
          )
        }
      />
    );
    return {
      id: source.key,
      cells: [
        <>
          {source.name}
          {fixed && (
            <>
              {' '}
              <Badge>{source.tvbox ? 'TVBox' : '設定檔'}</Badge>
            </>
          )}
          <small className='ui-aa-s'>
            代號 <span translate='no'>{source.key}</span>
          </small>
        </>,
        source.channelNumber || source.disabled ? (
          <span className='ui-num'>{source.channelNumber || 0}</span>
        ) : (
          <Badge kind='warn' icon={CircleAlert}>
            {source.channelNumber === undefined ? '還沒讀取' : '讀不到頻道'}
          </Badge>
        ),
        <span key='url' className='ui-hide-m ui-aa-u' translate='no'>
          {source.url.replace(/^https?:\/\//, '')}
          <small className='ui-aa-s'>{extra}</small>
        </span>,
        // 手機的卡片放不下，能編輯的來源改到編輯面板裡選
        fixed ? mode : <span className='ui-hide-m'>{mode}</span>,
        <RowSw
          key='on'
          label={`啟用「${source.name}」`}
          checked={!source.disabled}
          onChange={(on) =>
            flip(
              source.key,
              { disabled: !on },
              { action: on ? 'enable' : 'disable', key: source.key }
            )
          }
        />,
        <>
          <Grip name={source.name} className='ui-aa-grip'>
            拖曳
          </Grip>
          {!fixed && (
            <Btn
              sm
              aria-label={`編輯「${source.name}」`}
              onClick={() => setEditing(source)}
            >
              編輯
            </Btn>
          )}
        </>,
      ],
    };
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            <span className='ui-num'>{sources.length}</span> 個來源，
            <span className='ui-num'>{channels}</span> 個頻道{'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn icon={Plus} onClick={() => setAdding(true)}>
          新增來源
        </Btn>
        <Btn
          icon={RefreshCw}
          busy={busy === 'refresh'}
          disabled={!sources.length}
          onClick={refreshChannels}
        >
          重新整理頻道
        </Btn>
      </AdminHead>

      {sorted.length > 0 ? (
        <>
          <SortTbl
            head={['來源', '頻道', '清單網址', '播放方式', '啟用', '']}
            rows={sorted.map(row)}
            onMove={move}
          />
          <p className='ui-dim ui-aa-tip'>
            上面的來源先出現。按住「拖曳」可以換順序。
          </p>
        </>
      ) : (
        <Empty
          icon={Tv}
          title='還沒有直播來源'
          acts={
            <Btn icon={Plus} onClick={() => setAdding(true)}>
              新增來源
            </Btn>
          }
        >
          加一個 M3U 頻道清單，「電視直播」頁就看得到頻道。
        </Empty>
      )}

      <section className='ui-sec ui-aa-form'>
        <div className='ui-aa-num'>
          <Field
            label='幾小時更新一次頻道'
            type='number'
            inputMode='numeric'
            min={1}
            step={1}
            value={hours ?? savedHours}
            hint='最少 1 小時'
            onChange={(event) => setHours(event.target.value)}
          />
        </div>
        <div className='ui-fd'>
          <span className='ui-fd-l'>TVBox 的直播來源</span>
          <div>
            <Btn
              icon={CloudDownload}
              busy={busy === 'tvbox'}
              disabled={!config?.TVBoxBridgeConfig?.Enabled}
              onClick={syncTVBox}
            >
              從 TVBox 讀取
            </Btn>
          </div>
          <small>
            要先開
            <Link className='ui-ab-l' href='/admin?s=tvbox'>
              TVBox 橋接
            </Link>
            ，讀到的不能在這裡編輯
          </small>
        </div>
      </section>
      <SaveBar
        changes={Number(moved) + Number(newHours !== savedHours)}
        save={moved && newHours === savedHours ? '儲存順序' : '儲存'}
        busy={busy === 'save'}
        onSave={saveAll}
        onReset={() => {
          reset();
          setHours(null);
        }}
      />

      {(adding || editing) && (
        <LiveSheet
          source={editing ?? undefined}
          onSave={saveSource}
          onDelete={editing ? () => remove(editing) : undefined}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </>
  );
};
// 网络直播配置组件
const WebLiveConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<WebLiveRoom | null>(null);
  const [agreeing, setAgreeing] = useState(false);
  const saved = useMemo(() => config?.WebLiveConfig || [], [config]);
  const {
    rows: rooms,
    call,
    flip,
  } = useAdminRows(
    saved,
    (room) => room.key,
    '/api/admin/web-live',
    refreshConfig
  );
  const open = config?.WebLiveEnabled ?? false;

  const remove = async (room: WebLiveRoom) => {
    const sure = await confirmBox({
      title: `刪除「${room.name}」？`,
      text: '全站的人都會看不到這個直播間。只是暫時不用的話，關掉就好。',
      yes: '刪除直播間',
      danger: true,
    });
    if (!sure) return;
    if (await call({ action: 'delete', key: room.key }, '沒有刪除成功')) {
      toast(`已經刪除「${room.name}」`);
    }
  };

  const row = (room: WebLiveRoom) => {
    const fixed = room.from === 'config';
    const platform =
      WEB_LIVE_PLATFORMS.find((item) => item.value === room.platform)?.label ??
      room.platform;
    const roomId = (
      <span className='ui-num' translate='no'>
        {room.roomId}
      </span>
    );
    return {
      id: room.key,
      cells: [
        room.name,
        fixed ? platform : <span className='ui-hide-m'>{platform}</span>,
        fixed ? roomId : <span className='ui-hide-m'>{roomId}</span>,
        <RowSw
          key='on'
          label={`開放「${room.name}」`}
          checked={!room.disabled}
          onChange={(on) =>
            flip(
              room.key,
              { disabled: !on },
              { action: on ? 'enable' : 'disable', key: room.key }
            )
          }
        />,
        fixed ? (
          <span className='ui-dim'>寫在設定檔裡，只能開關</span>
        ) : (
          <>
            <Btn
              sm
              aria-label={`編輯「${room.name}」`}
              onClick={() => setEditing(room)}
            >
              編輯
            </Btn>
            <Btn
              sm
              kind='dt'
              aria-label={`刪除「${room.name}」`}
              onClick={() => remove(room)}
            >
              刪除…
            </Btn>
          </>
        ),
      ],
    };
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            把常看的直播間放進網站{'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn kind='p' icon={Plus} onClick={() => setAdding(true)}>
          新增直播間
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        <List>
          <Sw
            name='開放網路直播'
            sub='關掉後，全站都看不到這一區'
            checked={open}
            onChange={async (on) => {
              if (on) setAgreeing(true);
              else await call({ action: 'toggleEnabled', enabled: false });
            }}
          />
        </List>
        <h3 className='ui-lt'>直播間</h3>
        {rooms.length > 0 ? (
          <>
            <Tbl
              head={['名稱', '平台', '房間號碼', '開放', '']}
              rows={rooms.map(row)}
            />
            {rooms.some((room) => room.from === 'config') && (
              <p className='ui-dim'>
                寫在設定檔裡的直播間，要到
                <Link className='ui-ab-l' href='/admin?s=file'>
                  設定檔
                </Link>
                修改。
              </p>
            )}
          </>
        ) : (
          <Empty icon={Cast} title='還沒有直播間'>
            按上面的「新增直播間」，填平台和房間號碼就能加進來。
          </Empty>
        )}
      </div>
      {agreeing && (
        <AgreeSheet
          what='網路直播'
          onAgree={() => call({ action: 'toggleEnabled', enabled: true })}
          onClose={() => setAgreeing(false)}
        />
      )}
      {(adding || editing) && (
        <WebLiveSheet
          room={editing ?? undefined}
          onSave={async (draft) => {
            const done = await call(
              editing
                ? { action: 'edit', key: editing.key, ...draft }
                : { action: 'add', ...draft }
            );
            if (done) toast(editing ? '已經儲存' : '新增好了');
            return !!done;
          }}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </>
  );
};
function AdminPageClient() {
  const active = useAdminSection();
  /** 有些項目底下還有一頁：漫畫的來源、OpenList 的影片清單 */
  const page = useSearchParams().get('p');
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [role, setRole] = useState<'owner' | 'admin' | null>(null);
  const [failed, setFailed] = useState<'denied' | 'error' | null>(null);

  // 第一次讀不到要整頁說明；之後儲存完重讀失敗，畫面上還有舊的，跳提示就好
  const fetchConfig = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/config`);
      if (response.status === 401 || response.status === 403) {
        setFailed('denied');
        return;
      }
      if (!response.ok) throw new Error();
      const data = (await response.json()) as AdminConfigResult;
      setConfig(data.Config);
      setRole(data.Role);
      setFailed(null);
    } catch {
      setFailed('error');
      toast('讀不到後台設定，等一下再重新整理', { bad: true });
    }
  }, []);

  // 新版本用户列表状态
  const [usersV2, setUsersV2] = useState<Array<{
    username: string;
    role: 'owner' | 'admin' | 'user';
    banned: boolean;
    tags?: string[];
    enabledApis?: string[];
    created_at: number;
  }> | null>(null);

  // 用户列表分页状态
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [userTotal, setUserTotal] = useState(0);
  const [userListLoading, setUserListLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const userLimit = 10;

  // 获取新版本用户列表
  const fetchUsersV2 = useCallback(
    async (page = 1, search = userSearch) => {
      try {
        setUserListLoading(true);
        const params = new URLSearchParams({
          page: String(page),
          limit: String(userLimit),
        });
        const trimmedSearch = search.trim();
        if (trimmedSearch) {
          params.set('search', trimmedSearch);
        }
        const response = await fetch(`/api/admin/users?${params.toString()}`);
        if (response.ok) {
          const data = await response.json();
          setUsersV2(data.users);
          setUserTotalPages(data.totalPages || 1);
          setUserTotal(data.total || 0);
          setUserPage(page);
        }
      } catch (err) {
        console.error('获取新版本用户列表失败:', err);
      } finally {
        setUserListLoading(false);
      }
    },
    [userSearch]
  );

  // 刷新配置和用户列表
  const refreshConfigAndUsers = useCallback(async () => {
    await fetchConfig();
    await fetchUsersV2(userPage); // 保持当前页码
  }, [fetchConfig, fetchUsersV2, userPage]);

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig]);

  // 進到「使用者」才讀名單；每次切換項目回到最上面
  useEffect(() => {
    document.body.scrollTop = 0;
    if (active === 'user') void fetchUsersV2();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, page]);

  if (failed === 'denied') {
    return (
      <PageLayout title='後台' back='/'>
        <Empty
          icon={ShieldBan}
          title='這個帳號不能進後台'
          acts={
            <>
              <Btn kind='p' href='/login'>
                換帳號登入
              </Btn>
              <Btn href='/'>回首頁</Btn>
            </>
          }
        >
          只有站長和管理員可以。請站長把你設為管理員，或換一個帳號登入。
        </Empty>
      </PageLayout>
    );
  }

  const owner = role === 'owner';
  const shared = { config, refreshConfig: fetchConfig };
  const sections: Record<string, () => React.ReactNode> = {
    home: () => <AdminList owner={owner} />,
    file: () => owner && <ConfigFileComponent {...shared} />,
    video: () => <VideoSourceConfig {...shared} />,
    script: () => <VideoSourceScriptLab />,
    tvbox: () => <TVBoxBridgeAdminComponent {...shared} />,
    live: () => <LiveSourceConfig {...shared} />,
    site: () => <SiteConfigComponent {...shared} />,
    reg: () => <RegistrationConfigComponent {...shared} />,
    theme: () => <ThemeConfigComponent {...shared} />,
    user: () => (
      <UserConfig
        config={config}
        role={role}
        refreshConfig={refreshConfigAndUsers}
        usersV2={usersV2}
        userPage={userPage}
        userTotalPages={userTotalPages}
        userTotal={userTotal}
        fetchUsersV2={fetchUsersV2}
        userListLoading={userListLoading}
        userSearch={userSearch}
        setUserSearch={setUserSearch}
      />
    ),
    music: () => <MusicConfigComponent {...shared} />,
    manga: () =>
      page === 'sources' ? (
        <MangaSourceManagerPanel />
      ) : (
        <SuwayomiConfigComponent {...shared} />
      ),
    books: () => <OPDSConfigComponent {...shared} />,
    weblive: () => <WebLiveConfig {...shared} />,
    openlist: () =>
      page === 'list' ? (
        <OpenListVideos {...shared} />
      ) : (
        <OpenListConfigComponent {...shared} />
      ),
    emby: () => <EmbyConfigComponent {...shared} owner={owner} />,
    xiaoya: () => <XiaoyaConfigComponent {...shared} />,
    request: () => <MovieRequestsComponent {...shared} />,
    anime: () => <AnimeSubscriptionComponent {...shared} />,
    pan: () => <NetDiskConfigComponent {...shared} />,
    ai: () => <AIConfigComponent {...shared} />,
    mail: () => <EmailConfigComponent {...shared} />,
    tg: () => <TelegramConfigComponent {...shared} />,
    cat: () => <CategoryConfig {...shared} />,
    ad: () => <CustomAdFilterConfig {...shared} />,
    data: () =>
      owner && <DataMigration onRefreshConfig={refreshConfigAndUsers} />,
  };

  let body: React.ReactNode = (sections[active] ?? sections.home)();
  if (!config) {
    body =
      failed === 'error' ? (
        <Empty
          icon={WifiOff}
          title='讀不到後台設定'
          acts={
            <Btn kind='p' onClick={() => void fetchConfig()}>
              再試一次
            </Btn>
          }
        >
          可能是網路斷了，或網站正在重新啟動。
        </Empty>
      ) : (
        <>
          <p className='ui-dim' role='status'>
            正在讀取後台設定
          </p>
          <div className='ui-list ui-aa-sk' aria-hidden>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className='ui-li'>
                <i />
              </div>
            ))}
          </div>
        </>
      );
  }
  const titles: Record<string, string> = {
    'manga/sources': '管理漫畫來源',
    'openlist/list': '影片清單',
  };
  return (
    <AdminFrame owner={owner} title={titles[`${active}/${page}`]}>
      {body}
    </AdminFrame>
  );
}

export default function AdminPage() {
  return (
    <Suspense>
      <AdminPageClient />
    </Suspense>
  );
}
