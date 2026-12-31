import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

// Above the bar at the bottom of the page (tabs or reader buttons) and the mini player, so a
// message never covers a button.
const offset = {
  bottom: "calc(var(--mq-page-bar, env(safe-area-inset-bottom)) + var(--mq-mini, 0px) + 0.75rem)",
};

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      offset={offset}
      mobileOffset={offset}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
