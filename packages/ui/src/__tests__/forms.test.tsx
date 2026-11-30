import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { renderWithProviders } from '../../testing/renderWithProviders';
import {
  Checkbox,
  lightTheme,
  NumberField,
  PasswordField,
  RadioGroup,
  Select,
  sizes,
  TextField,
} from '../index';

describe('TextField', () => {
  it('labels the input and forwards text changes', async () => {
    const onChangeText = jest.fn();
    await renderWithProviders(
      <TextField
        label="Full name"
        required
        value=""
        onChangeText={onChangeText}
        placeholder="Name"
      />,
    );
    const input = screen.getByLabelText('Full name');
    expect(screen.getByText('Full name *')).toBeOnTheScreen();
    expect(screen.getByLabelText('required')).toBeOnTheScreen();
    await fireEvent.changeText(input, 'Asha');
    expect(onChangeText).toHaveBeenCalledWith('Asha');
  });

  it('shows helper text, or the validation error in place of it', async () => {
    const view = await renderWithProviders(
      <TextField label="Email" helperText="We never share it." value="" onChangeText={jest.fn()} />,
    );
    expect(screen.getByText('We never share it.')).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).toBeNull();

    await view.rerender(
      <TextField
        label="Email"
        helperText="We never share it."
        error="Enter a valid email."
        value=""
        onChangeText={jest.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email.');
    expect(screen.queryByText('We never share it.')).toBeNull();
    expect(screen.getByLabelText('Email').props.accessibilityHint).toBe('Enter a valid email.');
  });

  it('highlights the frame on focus', async () => {
    await renderWithProviders(<TextField label="City" value="" onChangeText={jest.fn()} />);
    const input = screen.getByLabelText('City');
    await fireEvent(input, 'focus');
    expect(input.parent).toHaveStyle({
      borderColor: lightTheme.colors.primary,
      borderWidth: sizes.focusBorderWidth,
    });
    await fireEvent(input, 'blur');
    expect(input.parent).toHaveStyle({ borderColor: lightTheme.colors.border });
  });

  it('is read-only when disabled or loading', async () => {
    const view = await renderWithProviders(
      <TextField label="Code" disabled value="" onChangeText={jest.fn()} />,
    );
    expect(screen.getByLabelText('Code').props.editable).toBe(false);

    await view.rerender(<TextField label="Code" loading value="" onChangeText={jest.fn()} />);
    expect(screen.getByLabelText('Code').props.editable).toBe(false);
    expect(screen.getByTestId('field-loading')).toBeOnTheScreen();
  });
});

describe('NumberField', () => {
  function Harness({ allowDecimal = false }: { allowDecimal?: boolean }) {
    const [value, setValue] = useState<number | null>(null);
    return (
      <>
        <NumberField
          label="Age"
          value={value}
          onChangeValue={setValue}
          allowDecimal={allowDecimal}
        />
        <TextField label="Echo" value={String(value)} onChangeText={jest.fn()} />
      </>
    );
  }

  it('accepts digits only and reports a number', async () => {
    await renderWithProviders(<Harness />);
    const input = screen.getByLabelText('Age');
    expect(input.props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(input, '4a2');
    expect(input.props.value).toBe('42');
    expect(screen.getByLabelText('Echo').props.value).toBe('42');
    await fireEvent.changeText(input, '');
    expect(screen.getByLabelText('Echo').props.value).toBe('null');
  });

  it('keeps incomplete decimals as text until they parse', async () => {
    await renderWithProviders(<Harness allowDecimal />);
    const input = screen.getByLabelText('Age');
    await fireEvent.changeText(input, '12.');
    expect(input.props.value).toBe('12.');
    expect(screen.getByLabelText('Echo').props.value).toBe('null');
    await fireEvent.changeText(input, '12.5.1');
    expect(input.props.value).toBe('12.51');
    expect(screen.getByLabelText('Echo').props.value).toBe('12.51');
  });
});

describe('PasswordField', () => {
  it('hides the value until the toggle is pressed', async () => {
    await renderWithProviders(
      <PasswordField label="Password" value="secret" onChangeText={jest.fn()} />,
    );
    const input = screen.getByLabelText('Password');
    expect(input.props.secureTextEntry).toBe(true);
    expect(input.props.autoCorrect).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeOnTheScreen();
  });
});

describe('Select', () => {
  const options = [
    { label: 'English', value: 'en' },
    { label: 'Hindi', value: 'hi' },
  ] as const;

  function Harness({ error }: { error?: string }) {
    const [value, setValue] = useState<'en' | 'hi' | null>(null);
    return (
      <Select
        label="Language"
        options={options}
        value={value}
        onChange={setValue}
        {...(error === undefined ? {} : { error })}
      />
    );
  }

  it('opens the options and selects one', async () => {
    await renderWithProviders(<Harness />);
    const trigger = screen.getByRole('combobox', { name: 'Language' });
    expect(trigger).toHaveTextContent(/Select an option/);
    await fireEvent.press(trigger);
    expect(screen.getByRole('menuitem', { name: 'English' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Hindi' }));
    expect(screen.queryByRole('menuitem')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveTextContent(/Hindi/);
  });

  it('presents validation errors', async () => {
    await renderWithProviders(<Harness error="Choose a language." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a language.');
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveStyle({
      borderColor: lightTheme.colors.danger,
    });
  });

  it('cannot be opened while disabled', async () => {
    await renderWithProviders(
      <Select label="Language" options={options} value={null} onChange={jest.fn()} disabled />,
    );
    const trigger = screen.getByRole('combobox', { name: 'Language' });
    expect(trigger).toBeDisabled();
    await fireEvent.press(trigger);
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
});

describe('Checkbox', () => {
  it('toggles and exposes its checked state', async () => {
    function Harness() {
      const [checked, setChecked] = useState(false);
      return <Checkbox label="I agree" checked={checked} onChange={setChecked} />;
    }
    await renderWithProviders(<Harness />);
    const checkbox = screen.getByRole('checkbox', { name: 'I agree' });
    expect(checkbox).not.toBeChecked();
    await fireEvent.press(checkbox);
    expect(screen.getByRole('checkbox', { name: 'I agree' })).toBeChecked();
  });

  it('shows errors and ignores presses while disabled', async () => {
    const onChange = jest.fn();
    await renderWithProviders(
      <Checkbox label="Terms" checked={false} onChange={onChange} disabled error="Required." />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Required.');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Terms' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('RadioGroup', () => {
  const options = [
    { label: 'Light', value: 'light' },
    { label: 'Dark', value: 'dark' },
    { label: 'Unavailable', value: 'none', disabled: true },
  ] as const;

  it('selects a single option', async () => {
    function Harness() {
      const [value, setValue] = useState<'light' | 'dark' | 'none'>('light');
      return <RadioGroup label="Theme" options={options} value={value} onChange={setValue} />;
    }
    await renderWithProviders(<Harness />);
    expect(screen.getByText('Theme')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Light' })).not.toBeChecked();
  });

  it('does not select disabled options', async () => {
    const onChange = jest.fn();
    await renderWithProviders(
      <RadioGroup label="Theme" options={options} value="light" onChange={onChange} />,
    );
    const disabled = screen.getByRole('radio', { name: 'Unavailable' });
    expect(disabled).toBeDisabled();
    await fireEvent.press(disabled);
    expect(onChange).not.toHaveBeenCalled();
  });
});
