import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع في عرض الصفحة.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center bg-[#F4F5F7] dark:bg-[#0D131C] p-6"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-8 text-center">
            <h1 className="text-xl font-bold text-[#1B2D45] dark:text-[#EDF2F7] mb-2">
              عذراً، حدث خطأ مؤقت
            </h1>
            <p className="text-sm text-[#5A6778] dark:text-[#9AA8BC] mb-6 leading-relaxed">
              واجهت شبكة جويلي مشكلة غير متوقعة أثناء تحميل هذا القسم. يرجى تحديث الصفحة والمحاولة مجدداً.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
