/** Switches the phone on as a pad and shows the code to scan. */
import { T, useGT } from "gt-react";
import { SmartphoneIcon } from "lucide-react";
import { useId } from "react";

import { Button } from "../../../../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../../../components/ui/popover";
import { QRCodeSvg } from "../../../../components/ui/qr-code";
import { Switch } from "../../../../components/ui/switch";
import { useCopyToClipboard } from "../../../../hooks/useCopyToClipboard";
import type { Phone } from "./usePhone";

export function PhoneControl({ phone }: { phone: Phone }) {
  const gt = useGT();
  const title = useId();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const { on, setOn, url, problem, pad } = phone;
  return (
    <Popover>
      <PopoverTrigger
        render={<Button size="icon-sm" variant={on ? "default" : "ghost"} />}
        aria-label={gt`Play with a phone`}
        title={gt`Play with a phone (experimental)`}
      >
        <SmartphoneIcon aria-hidden />
      </PopoverTrigger>
      <PopoverPopup align="end" width="sm" aria-labelledby={title}>
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex items-center gap-2">
            <h2 id={title} className="flex-1 font-medium">
              <T>Phone as a pad</T>{" "}
              <span className="text-xs font-normal text-muted-foreground">
                <T>Experimental</T>
              </span>
            </h2>
            <Switch size="sm" checked={on} onCheckedChange={setOn} aria-labelledby={title} />
          </div>
          {on && url !== null && pad === null && (
            <>
              <div className="self-center rounded-lg bg-white p-3">
                <QRCodeSvg value={url} size={176} title={gt`Code to open the pad on a phone`} />
              </div>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 text-xs break-all select-all">{url}</code>
                <Button size="xs" variant="outline" onClick={() => copyToClipboard(url)}>
                  {isCopied ? <T>Copied</T> : <T>Copy link</T>}
                </Button>
              </div>
            </>
          )}
          <p role="status" className="text-xs text-muted-foreground">
            {problem !== null ? (
              <span className="text-destructive">{problem}</span>
            ) : !on ? (
              <T>
                Your phone's screen becomes the drum or the lanes. This opens a small server on your
                network until you switch it off or close the game.
              </T>
            ) : url === null ? (
              <T>Starting...</T>
            ) : pad === null ? (
              <T>
                Scan it with a phone on the same Wi-Fi, or open the link there. If nothing opens,
                that network keeps devices apart: use the phone's hotspot.
              </T>
            ) : (
              <T>Connected. Pick a song and play on the phone.</T>
            )}
          </p>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
