import { Building2, Palette, ShieldCheck } from "lucide-react";

import { DataTableShell } from "@/components/data-table-shell";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { SettingsSection } from "@/components/settings-section";
import { StatCard } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ThemeToggle } from "@/components/theme-toggle";
import { formatDate, formatPercent } from "@/lib/utils";

export const metadata = {
  title: "Style guide",
};

export default function StyleGuidePage() {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 p-8">
      <PageHeader
        icon={Palette}
        title="Style guide"
        description="Design-token reference for shared shadcn/ui primitives (light & dark)."
        actions={<ThemeToggle />}
      />

      <Card>
        <CardHeader>
          <CardTitle>Buttons</CardTitle>
          <CardDescription>
            Variants extend one primitive via tokens.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button>Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Badges &amp; formatters</CardTitle>
          <CardDescription>Shared helpers from lib/utils.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Badge>Compliant</Badge>
          <Badge variant="secondary">Pending</Badge>
          <Badge variant="outline">Draft</Badge>
          <Badge variant="destructive">Finding</Badge>
          <span className="text-muted-foreground text-sm">
            Score {formatPercent(0.732)} · Due {formatDate(new Date())}
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Form controls</CardTitle>
        </CardHeader>
        <CardContent className="grid max-w-sm gap-2">
          <Label htmlFor="example">Vendor name</Label>
          <Input id="example" placeholder="Acme Logistics" />
        </CardContent>
      </Card>
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Shared composites</h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Vendors tracked"
            value={55}
            icon={<Building2 className="size-4" />}
            tone="accent"
            note="Across 12 frameworks"
          />
          <StatCard
            label="Controls verified"
            value={42}
            icon={<ShieldCheck className="size-4" />}
            tone="success"
            trend="up"
          />
          <StatCard
            label="Appearance updates"
            value={3}
            icon={<Palette className="size-4" />}
            tone="neutral"
          />
        </div>

        <SectionCard
          title="Section card"
          description="Presentation-only shell for grouped content."
          actions={
            <Button variant="outline" size="sm">
              Action
            </Button>
          }
        >
          <p className="text-muted-foreground text-sm">
            The body keeps the current 24px padding unless the section is flush.
          </p>
        </SectionCard>

        <SettingsSection
          icon={Palette}
          title="Settings section"
          description="Admin sections share one tinted head band."
        >
          <div className="grid max-w-sm gap-2">
            <Label htmlFor="settings-example">Setting</Label>
            <Input id="settings-example" placeholder="Value" />
          </div>
        </SettingsSection>

        <FilterBar
          trailing={
            <Button type="button" variant="secondary">
              Filter
            </Button>
          }
        >
          <FilterField label="Search" htmlFor="filter-search">
            <Input id="filter-search" placeholder="Name or email..." />
          </FilterField>
          <FilterField label="Tier" htmlFor="filter-tier">
            <Input id="filter-tier" placeholder="Medium" />
          </FilterField>
        </FilterBar>

        <DataTableShell
          title="Data table"
          description="Section shell with a flush table body."
          footer={
            <p className="text-muted-foreground text-xs">Showing 2 of 2</p>
          }
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendor</TableHead>
                <TableHead>Tier</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Acme Logistics</TableCell>
                <TableCell>Medium</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Northwind</TableCell>
                <TableCell>Low</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </DataTableShell>

        <EmptyState
          icon="vendors"
          title="No vendors yet"
          description="Add a vendor to start tracking third-party risk."
          compact
        />
      </div>
    </main>
  );
}
