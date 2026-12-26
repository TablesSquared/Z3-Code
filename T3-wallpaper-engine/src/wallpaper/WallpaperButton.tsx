import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { WallpaperIcon } from "lucide-react";

import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import { SidebarMenuButton, SidebarMenuItem } from "../../../components/ui/sidebar";
import { useBuiltIn } from "../../builtIns";
import { addKoi, isPond, removeKoi, showLook, useWallpaper } from "./looks";

const THEME_ONLY = "";

export function WallpaperButton() {
  return useBuiltIn("wallpaper") ? <LooksMenu /> : null;
}

/** Switches between the saved looks from the sidebar. */
function LooksMenu() {
  const gt = useGT();
  const navigate = useNavigate();
  const { looks, activeId, koi } = useWallpaper();
  const inPond = isPond(looks.find(({ id }) => id === activeId)?.scene);
  return (
    <SidebarMenuItem className="shrink-0">
      <Menu>
        <MenuTrigger
          render={
            <SidebarMenuButton size="icon" aria-label={gt`Wallpaper`} title={gt`Wallpaper`} />
          }
        >
          <WallpaperIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup side="top" align="start">
          <MenuRadioGroup
            value={activeId ?? THEME_ONLY}
            onValueChange={(id: string) => showLook(id === THEME_ONLY ? null : id)}
          >
            <MenuRadioItem value={THEME_ONLY}>
              <T>Theme only</T>
            </MenuRadioItem>
            {looks.map(({ id, name }) => (
              <MenuRadioItem key={id} value={id}>
                {name}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuItem onClick={addKoi}>
            <T>Add a koi</T>
          </MenuItem>
          {koi > 0 && !inPond ? (
            <MenuItem onClick={removeKoi}>
              <T>Remove the added koi</T>
            </MenuItem>
          ) : null}
          <MenuItem onClick={() => void navigate({ to: "/settings/appearance" })}>
            <T>Edit wallpapers…</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
    </SidebarMenuItem>
  );
}
