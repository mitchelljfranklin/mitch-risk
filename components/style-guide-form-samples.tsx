"use client";

import { Combobox } from "@/components/ui/combobox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const VENDOR_OPTIONS = [
  { id: "acme", label: "Acme Logistics" },
  { id: "northwind", label: "Northwind" },
  { id: "salesforce", label: "Salesforce" },
];

export function StyleGuideFormSamples() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Form controls</CardTitle>
        <CardDescription>
          Labels stay visible. Errors use the destructive token and a role
          alert. Selects and comboboxes keep their accessible labels.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" htmlFor="sg-name">
          <Input id="sg-name" placeholder="Acme Logistics" />
        </FormField>
        <FormField label="Tier" htmlFor="sg-tier">
          {(controlProps) => (
            <Select defaultValue="medium">
              <SelectTrigger id={controlProps.id}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
              </SelectContent>
            </Select>
          )}
        </FormField>
        <FormField label="Vendor" htmlFor="sg-vendor">
          {(controlProps) => (
            <Combobox
              id={controlProps.id}
              name="sg-vendor"
              options={VENDOR_OPTIONS}
              placeholder="Search vendors..."
              emptyText="No vendors found."
              aria-describedby={controlProps["aria-describedby"]}
              aria-invalid={Boolean(controlProps["aria-invalid"])}
            />
          )}
        </FormField>
        <FormField
          label="Email"
          htmlFor="sg-email"
          helpText="We only use this address for account notices."
          error="Enter a valid email address."
        >
          <Input id="sg-email" type="email" defaultValue="not-an-email" />
        </FormField>
        <div className="flex items-center gap-2">
          <Checkbox id="sg-overdue" defaultChecked />
          <Label htmlFor="sg-overdue">Overdue only</Label>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium">Scope</span>
          <RadioGroup
            defaultValue="all"
            className="flex flex-wrap gap-4"
            aria-label="Scope"
          >
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="all" id="sg-scope-all" />
              All
            </label>
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="mine" id="sg-scope-mine" />
              Mine
            </label>
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="overdue" id="sg-scope-overdue" />
              Overdue
            </label>
          </RadioGroup>
        </div>
      </CardContent>
    </Card>
  );
}
