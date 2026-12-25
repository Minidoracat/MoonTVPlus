'use client';

import { type ReactNode, Children, Component, isValidElement } from 'react';

import { confirmBox } from '@/components/ui';

interface Panel {
  isOpen?: boolean;
  onClose?: () => void;
}

const openPanels = (children: ReactNode) =>
  Children.toArray(children).flatMap((child) =>
    isValidElement<Panel>(child) && child.props.isOpen ? [child.props] : []
  );

/** 按了才下載的面板抓不到時，說明原因並請人重新整理，頁面其他地方照常能用 */
export default class LazyPanelBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('功能面板載入失敗:', error);
    void this.ask();
  }

  componentDidUpdate(previous: { children: ReactNode }) {
    // 關掉說明後又按了一次同一顆按鈕，要再說一次，不能沒有反應
    if (
      this.state.failed &&
      openPanels(this.props.children).length &&
      !openPanels(previous.children).length
    ) {
      void this.ask();
    }
  }

  ask = async () => {
    const reload = await confirmBox({
      title: '這個功能沒有打開',
      text: '網路可能斷了一下。重新整理後，再按一次就好。',
      yes: '重新整理',
      no: '關閉',
    });
    if (reload) window.location.reload();
    else openPanels(this.props.children).forEach(({ onClose }) => onClose?.());
  };

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
