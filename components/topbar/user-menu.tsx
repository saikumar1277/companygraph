"use client";

import { LogOut } from "lucide-react";
import { useAuth } from "@/components/auth/auth-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu() {
  const { user, signOut } = useAuth();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account: ${user.username}`}
        title={user.username}
        className="flex h-8 items-center gap-1.5 rounded-md px-1 text-[12.5px] text-zinc-400 transition-colors hover:bg-white/6 hover:text-zinc-200 aria-expanded:bg-white/6"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-gradient-to-br from-[#4f8cff] to-[#a37bff] text-[11px] font-semibold text-white uppercase">
          {user.username.charAt(0)}
        </span>
        <span className="hidden max-w-24 truncate 2xl:inline">{user.username}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            Signed in as <span className="font-medium text-foreground">{user.username}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-[13px]" onClick={signOut}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
